"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useState, useEffect } from "react";
import { AlertCircle, Loader2, Shield, UserPlus } from "lucide-react";
import { createUserWithEmailAndPassword, updateProfile, onAuthStateChanged, signOut } from "firebase/auth";
import { collection, addDoc, doc, increment, setDoc } from "firebase/firestore";

import { auth, db } from "@/app/lib/firebase"; // UPDATED
import { withDecoyQuery } from "@/app/lib/decoy-session";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

function getFirebaseErrorMessage(code: string): string {
  switch (code) {
    case "auth/email-already-in-use":
      return "This email is already in use. Please sign in instead.";
    case "auth/invalid-email":
      return "Please enter a valid email address.";
    case "auth/weak-password":
      return "Password is too weak. Use at least 6 characters.";
    case "auth/network-request-failed":
      return "Network error. Check your connection and try again.";
    default:
      return "Unable to create your account. Please try again.";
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

export default function SignupPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [authChecking, setAuthChecking] = useState(true);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (user) {
        // User is already authenticated, redirect to dashboard
        router.push("/dashboard");
      } else {
        setAuthChecking(false);
      }
    });

    return () => unsubscribe();
  }, [router]);

  // Show loading state while checking authentication
  if (authChecking) {
    return (
      <section className="relative flex min-h-screen items-center justify-center overflow-hidden bg-background px-4 py-14 text-foreground sm:px-6 lg:px-8">
        <div className="flex items-center justify-center">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
        </div>
      </section>
    );
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setLoading(true);

    try {
      // 1. Analyze the input for injection attacks
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000);
      const res = await fetch("/api/classify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ payload: `${name.trim()} ${email.trim()} ${password}` }),
        signal: controller.signal,
      });
      clearTimeout(timeoutId);
      const analysisData = await res.json();

      console.log("Classify API response:", analysisData); // Added logging

      // If backend failed or engine is offline, throw error
      if (analysisData.error) {
        throw new Error(analysisData.details || analysisData.error);
      }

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
          // Analytics write failed — don't block signup
        }
      }

      if (shouldRouteToDecoy(analysisData)) {
        if (attackType === "xss" || attackType === "sqli") {
          try {
            await addDoc(collection(db, "input_attacks"), {
              ...analysisData,
              attack_type: attackType,
              source: "signup_attempt",
              timestamp: new Date().toISOString(),
            });
          } catch {
            // Analytics write failed — still route to decoy
          }
        }
        // Redirect to dummy dashboard
        router.push(withDecoyQuery("/dashboard"));
        return;
      }

      // 2. Proceed with actual authentication
      const credentials = await createUserWithEmailAndPassword(
        auth,
        email.trim(),
        password
      );

      if (name.trim()) {
        await updateProfile(credentials.user, { displayName: name.trim() });
      }

      await setDoc(
        doc(db, "users", credentials.user.uid),
        {
          uid: credentials.user.uid,
          email: credentials.user.email ?? email.trim(),
          displayName: name.trim(),
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );

      router.push("/dashboard");
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error("Signup error:", err);
      if (message.includes("aborted") || message.includes("Abort")) {
        setError("Security check timed out. Please try again.");
      } else {
        const code = (err as { code?: string }).code || "";
        const firebaseMsg = getFirebaseErrorMessage(code);
        // If code is empty/unknown, getFirebaseErrorMessage returns generic default
        // Show actual error message instead when it's not a Firebase auth error
        if (code && firebaseMsg !== "Unable to create your account. Please try again.") {
          setError(firebaseMsg);
        } else {
          setError(message || firebaseMsg);
        }
      }
      // Prevent auth-loop if user was created but profile/Firestore failed
      if (auth.currentUser) {
        await signOut(auth).catch(() => undefined);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="relative flex min-h-screen items-center justify-center overflow-hidden bg-background px-4 py-14 text-foreground sm:px-6 lg:px-8">
      <div className="pointer-events-none absolute left-0 top-0 h-80 w-80 rounded-full bg-primary/20 blur-[120px]" />
      <div className="pointer-events-none absolute -bottom-24 right-0 h-96 w-96 rounded-full bg-accent/40 blur-[140px]" />

      <Card className="relative w-full max-w-md rounded-3xl border-border/70 bg-card/85 shadow-[0_10px_60px_-20px_oklch(0.12_0.02_250)] backdrop-blur-xl">
        <CardHeader>
          <div className="mb-2 flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-full border border-primary/40 bg-primary/10">
              <Shield className="h-5 w-5 text-primary" />
            </div>
            <div>
              <p className="text-sm text-muted-foreground">CyberKavach</p>
              <CardTitle className="text-2xl">Create Account</CardTitle>
            </div>
          </div>
          <CardDescription>Sign up to start monitoring cyber threats with AI.</CardDescription>
        </CardHeader>

        <CardContent>
          <form className="space-y-4" onSubmit={handleSubmit}>
            <div className="space-y-2">
              <Label htmlFor="name">
                Full Name
              </Label>
              <Input
                id="name"
                type="text"
                autoComplete="name"
                value={name}
                onChange={(event) => { setName(event.target.value); setError(""); }}
                placeholder="Your name"
                disabled={loading}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="email" className={error && error.toLowerCase().includes('email') ? 'text-destructive' : ''}>
                Email
              </Label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => { setEmail(event.target.value); setError(""); }}
                required
                disabled={loading}
                className={error && error.toLowerCase().includes('email') ? 'border-destructive focus-visible:ring-destructive' : ''}
                placeholder="you@example.com"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="password" className={error && error.toLowerCase().includes('password') ? 'text-destructive' : ''}>
                Password
              </Label>
              <Input
                id="password"
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(event) => { setPassword(event.target.value); setError(""); }}
                required
                minLength={6}
                disabled={loading}
                className={error && error.toLowerCase().includes('password') ? 'border-destructive focus-visible:ring-destructive' : ''}
                placeholder="At least 6 characters"
              />
            </div>

            {error ? (
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}

            <Button type="submit" disabled={loading} className="h-11 w-full rounded-xl">
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
              {loading ? "Creating account..." : "Sign Up"}
            </Button>
          </form>

          <p className="mt-5 text-center text-sm text-muted-foreground">
            Already have an account?{" "}
            <Link className="font-medium text-primary hover:underline" href="/login">
              Sign in
            </Link>
          </p>
        </CardContent>
      </Card>
    </section>
  );
}