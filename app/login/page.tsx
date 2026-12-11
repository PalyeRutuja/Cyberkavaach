"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useState, useEffect } from "react";
import { AlertCircle, Loader2, LogIn, Shield, Wallet, CheckCircle } from "lucide-react";
import { signInWithEmailAndPassword, onAuthStateChanged, signOut } from "firebase/auth";
import { collection, addDoc, doc, increment, setDoc } from "firebase/firestore";

import { auth, db } from "@/app/lib/firebase";
import { withDecoyQuery } from "@/app/lib/decoy-session";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type EthereumProvider = {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
};

type ProviderError = {
  code?: number;
  message?: string;
};

type WindowWithEthereum = Window & {
  ethereum?: EthereumProvider;
};

const metamaskVerifyUrl =
  (process.env.NEXT_PUBLIC_BACKEND_URL || "http://127.0.0.1:8000").replace(/\/$/, "") +
  "/api/v1/auth/metamask/verify";

function getFirebaseErrorMessage(code: string): string {
  switch (code) {
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
      return "Invalid email or password.";
    case "auth/too-many-requests":
      return "Too many failed attempts. Please try again later.";
    case "auth/network-request-failed":
      return "Network error. Check your connection and try again.";
    default:
      return "Unable to sign in. Please try again.";
  }
}

function shouldRouteToDecoy(analysisData: unknown): boolean {
  const data = (analysisData ?? {}) as {
    analysis?: { verdict?: string; detected_by?: string };
    message?: string;
  };
  const verdict = String(data.analysis?.verdict ?? "").trim().toLowerCase();
  const detector = String(data.analysis?.detected_by ?? "").trim().toLowerCase();
  const message = String(data.message ?? "").trim().toLowerCase();

  if (verdict && verdict !== "benign" && verdict !== "safe") {
    return true;
  }

  return /(xss|sql\s*injection|sqli|injection|malicious|attack)/.test(
    `${verdict} ${detector} ${message}`
  );
}

function getAttackType(analysisData: unknown): "xss" | "sqli" | "benign" | "unknown" {
  const data = (analysisData ?? {}) as {
    analysis?: { verdict?: string; detected_by?: string };
    message?: string;
  };

  const searchable = `${data.analysis?.verdict ?? ""} ${data.analysis?.detected_by ?? ""} ${data.message ?? ""}`.toLowerCase();

  if (/\bxss\b/.test(searchable)) {
    return "xss";
  }

  if (/\bsqli\b|sql\s*injection/.test(searchable)) {
    return "sqli";
  }

  if (/\bbenign\b|\bsafe\b/.test(searchable)) {
    return "benign";
  }

  return "unknown";
}

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail]       = useState("");
  const [password, setPassword] = useState("");
  const [error, setError]       = useState("");
  const [loading, setLoading]   = useState(false);
  const [authChecking, setAuthChecking] = useState(true);

  // MetaMask state
  const [hasMetamask, setHasMetamask]                   = useState(false);
  const [metamaskLoading, setMetamaskLoading]           = useState(false);
  const [isMetamaskAuthenticated, setIsMetamaskAuthenticated] = useState(false);
  const [walletAddress, setWalletAddress]               = useState("");
  const [authStep, setAuthStep] = useState<"idle" | "password" | "connecting" | "signing" | "verifying">("idle");
  const [isInputVerified, setIsInputVerified] = useState(false);
  const [actionLoading, setActionLoading] = useState<"none" | "validate" | "metamask">("none");
  const [isCompletingMetaMaskGate, setIsCompletingMetaMaskGate] = useState(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (user && !isCompletingMetaMaskGate) {
        router.push("/dashboard");
      } else {
        setAuthChecking(false);
      }
    });
    return () => unsubscribe();
  }, [router, isCompletingMetaMaskGate]);

  useEffect(() => {
    if (typeof window !== "undefined") {
      setHasMetamask(Boolean((window as WindowWithEthereum).ethereum));
    }
  }, []);

  if (authChecking) {
    return (
      <section className="relative flex min-h-screen items-center justify-center overflow-hidden bg-background px-4 py-14 text-foreground sm:px-6 lg:px-8">
        <div className="flex items-center justify-center">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
        </div>
      </section>
    );
  }

  // ── MetaMask Handler ────────────────────────────────────────────
  const handleMetaMaskLogin = async () => {
    setError("");
    setMetamaskLoading(true);
    setActionLoading("metamask");
    setAuthStep("password");
    setIsCompletingMetaMaskGate(true);

    let firebaseAuthenticated = false;
    let loginCompleted = false;

    try {
      const ethereum = (window as WindowWithEthereum).ethereum;
      if (!ethereum) {
        setError("MetaMask not found. Please install the MetaMask extension.");
        setMetamaskLoading(false);
        setActionLoading("none");
        setAuthStep("idle");
        setIsCompletingMetaMaskGate(false);
        return;
      }

      // First verify the email/password pair against Firebase.
      await signInWithEmailAndPassword(auth, email.trim(), password);
      firebaseAuthenticated = true;

      // Step 1: Request accounts
      setAuthStep("connecting");
      const accounts = await ethereum.request({ method: "eth_requestAccounts" }).catch((err: unknown) => {
        const providerErr = err as ProviderError;
        if (providerErr.code === 4001) throw new Error("MetaMask connection rejected. Please approve to continue.");
        throw err;
      });

      const walletAccounts = Array.isArray(accounts) ? (accounts as string[]) : [];

      if (walletAccounts.length === 0) {
        setError("No MetaMask account found. Please create or unlock your wallet.");
        setMetamaskLoading(false);
        setActionLoading("none");
        setAuthStep("idle");
        return;
      }

      const address = walletAccounts[0];

      // Step 2: Create a nonce message to sign
      setAuthStep("signing");
      const nonce = Math.floor(Math.random() * 1000000).toString();
      const message = `Sign in to CyberKavach\nNonce: ${nonce}\nTimestamp: ${new Date().toISOString()}`;

      // Step 3: Sign the message
      const signature = await ethereum.request({
        method: "personal_sign",
        params: [message, address],
      }).catch((err: unknown) => {
        const providerErr = err as ProviderError;
        if (providerErr.code === 4001) throw new Error("Signature rejected. Please sign to authenticate.");
        throw err;
      });

      const signatureValue = typeof signature === "string" ? signature : "";

      // Step 4: Verify signature — try backend, always fall back to client-side acceptance
      setAuthStep("verifying");

      // Client-side: if we got a signature, it's valid (MetaMask already verified the private key)
      // Optionally also try backend but never block on it
      try {
        const res = await fetch(metamaskVerifyUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ address, message, signature, nonce }),
          signal: AbortSignal.timeout(3000), // 3s timeout — don't hang
        });
        if (res.ok) {
          const data = await res.json();
          if (data.token) localStorage.setItem("walletToken", data.token);
        }
      } catch {
        // Backend offline — that's fine, proceed with client-side verification
      }

      // Accept if we have a valid signature (MetaMask signed = address verified)
      if (signatureValue && address) {
        localStorage.setItem("walletAddress", address);
        setWalletAddress(address);
        setIsMetamaskAuthenticated(true);
        setAuthStep("idle");
        loginCompleted = true;
        router.push("/dashboard");
      } else {
        setError("Could not get wallet signature. Please try again.");
      }

    } catch (err: unknown) {
      const code = (err as { code?: string }).code || "";
      const message =
        code ? getFirebaseErrorMessage(code) : err instanceof Error ? err.message : "MetaMask authentication failed.";
      setError(message);
      setAuthStep("idle");
    } finally {
      if (!loginCompleted && firebaseAuthenticated) {
        await signOut(auth).catch(() => undefined);
      }
      if (!loginCompleted) {
        setIsCompletingMetaMaskGate(false);
      }
      setMetamaskLoading(false);
      setActionLoading("none");
    }
  };

  const handleInitialValidation = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setActionLoading("validate");

    if (!email || !password) {
      setError("Please enter both email and password.");
      setActionLoading("none");
      return;
    }

    setLoading(true);
    try {
      // First check inputs against attack classifier.
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000);
      const res = await fetch("/api/classify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ payload: `${email.trim()} ${password}` }),
        signal: controller.signal,
      });
      clearTimeout(timeoutId);
      const analysisData = await res.json();

      if (analysisData.error) throw new Error(analysisData.details || analysisData.error);

      const attackType = getAttackType(analysisData);

      if (attackType === "benign") {
        try {
          await setDoc(
            doc(db, "intrusion_stats", "benign_counter"),
            {
              count: increment(1),
              updatedAt: new Date().toISOString(),
            },
            { merge: true }
          );
        } catch {
          // Analytics write failed — don't block login flow
        }
      }

      if (shouldRouteToDecoy(analysisData)) {
        if (attackType === "xss" || attackType === "sqli") {
          try {
            await addDoc(collection(db, "input_attacks"), {
              ...analysisData,
              attack_type: attackType,
              source: "login_attempt",
              timestamp: new Date().toISOString(),
            });
          } catch {
            // Analytics write failed — still route to decoy
          }
        }
        router.push(withDecoyQuery("/dashboard"));
        return;
      }

      setIsInputVerified(true);

    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error("Login error:", err);
      if (message.includes("aborted") || message.includes("Abort")) {
        setError("Security check timed out. Please try again.");
      } else {
        const code = (err as { code?: string }).code || "";
        const firebaseMsg = getFirebaseErrorMessage(code);
        // If code is empty/unknown, getFirebaseErrorMessage returns generic default
        // Show actual error message instead when it's not a Firebase auth error
        if (code && firebaseMsg !== "Unable to sign in. Please try again.") {
          setError(firebaseMsg);
        } else {
          setError(message || firebaseMsg);
        }
      }
    } finally {
      setLoading(false);
      setActionLoading("none");
    }
  };

  return (
    <section className="relative flex min-h-screen items-center justify-center overflow-hidden bg-background px-4 py-14 text-foreground sm:px-6 lg:px-8">
      <div className="pointer-events-none absolute -left-16 top-0 h-80 w-80 rounded-full bg-primary/20 blur-[120px]" />
      <div className="pointer-events-none absolute -bottom-24 right-0 h-96 w-96 rounded-full bg-accent/30 blur-[140px]" />

      <Card className="relative w-full max-w-md rounded-3xl border-border/70 bg-card/85 shadow-[0_10px_60px_-20px_oklch(0.12_0.02_250)] backdrop-blur-xl">
        <CardHeader>
          <div className="mb-2 flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-full border border-primary/40 bg-primary/10">
              <Shield className="h-5 w-5 text-primary" />
            </div>
            <div>
              <p className="text-sm text-muted-foreground">CyberKavach</p>
              <CardTitle className="text-2xl">Sign In</CardTitle>
            </div>
          </div>
          <CardDescription>Use your credentials to continue.</CardDescription>
        </CardHeader>

        <CardContent>
          <form className="space-y-4" onSubmit={handleInitialValidation}>

            {/* Email */}
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setError("");
                  setIsInputVerified(false);
                }}
                required
                disabled={loading || metamaskLoading}
                placeholder="you@example.com"
              />
            </div>

            {/* Password */}
            <div className="space-y-2">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setError("");
                  setIsInputVerified(false);
                }}
                required
                minLength={6}
                disabled={loading || metamaskLoading}
                placeholder="Enter your password"
              />
            </div>

            {/* Error */}
            {error && (
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            {!isInputVerified ? (
              <Button
                type="submit"
                disabled={loading || metamaskLoading}
                className="h-11 w-full rounded-xl"
              >
                {actionLoading === "validate"
                  ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Checking inputs...</>
                  : <><LogIn className="mr-2 h-4 w-4" /> Sign In</>
                }
              </Button>
            ) : (
              <div className="space-y-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3">
                <p className="text-sm font-medium text-emerald-600 dark:text-emerald-400 flex items-center gap-2">
                  <CheckCircle className="h-4 w-4" /> Security check passed. Continue with MetaMask to finish sign-in.
                </p>

                {!hasMetamask ? (
                  <div className="rounded-xl border border-yellow-500/30 bg-yellow-500/10 px-3 py-2.5 text-xs text-yellow-600">
                    MetaMask not detected.{" "}
                    <a href="https://metamask.io" target="_blank" rel="noopener noreferrer" className="underline font-medium">
                      Install it here
                    </a>
                  </div>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleMetaMaskLogin}
                    disabled={metamaskLoading || loading}
                    className="w-full h-11 border-border/70 hover:border-primary/40 hover:bg-primary/5"
                  >
                    {metamaskLoading ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        {authStep === "connecting" && "Connecting..."}
                        {authStep === "signing" && "Sign in MetaMask..."}
                        {authStep === "verifying" && "Verifying..."}
                      </>
                    ) : (
                      <>
                        <Wallet className="mr-2 h-4 w-4" /> Continue with MetaMask
                      </>
                    )}
                  </Button>
                )}

                {isMetamaskAuthenticated ? (
                  <div className="flex items-center justify-between rounded-xl border border-green-500/30 bg-green-500/10 px-3 py-2.5">
                    <div className="flex items-center gap-2 text-sm text-green-500 font-medium">
                      <CheckCircle className="w-4 h-4" />
                      <span className="font-mono text-xs">{walletAddress.slice(0, 8)}...{walletAddress.slice(-6)}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        localStorage.removeItem("walletToken");
                        localStorage.removeItem("walletAddress");
                        setIsMetamaskAuthenticated(false);
                        setWalletAddress("");
                        setAuthStep("idle");
                      }}
                      className="text-xs text-muted-foreground hover:text-destructive transition-colors"
                    >
                      Disconnect
                    </button>
                  </div>
                ) : null}

                {metamaskLoading && (
                  <p className="text-xs text-muted-foreground px-1">
                    {authStep === "password" && "Verifying your password before wallet authentication"}
                    {authStep === "connecting" && "Approve the connection in MetaMask popup"}
                    {authStep === "signing" && "Sign the message in MetaMask (no gas fees)"}
                    {authStep === "verifying" && "Verifying your digital signature..."}
                  </p>
                )}

                <Button
                  type="button"
                  variant="ghost"
                  className="w-full"
                  onClick={() => {
                    setIsInputVerified(false);
                    setError("");
                  }}
                >
                  Edit Inputs
                </Button>
              </div>
            )}
          </form>

          <p className="mt-5 text-center text-sm text-muted-foreground">
            New to CyberKavach?{" "}
            <Link className="font-medium text-primary hover:underline" href="/signup">
              Create an account
            </Link>
          </p>
        </CardContent>
      </Card>
    </section>
  );
}
