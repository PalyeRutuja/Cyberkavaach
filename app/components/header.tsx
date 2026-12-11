"use client";

import React, { useState, useEffect, Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { Shield, Sparkles } from "lucide-react";
import { onAuthStateChanged, signOut, type User } from "firebase/auth";

import { auth } from "@/app/lib/firebase";
import { isDecoySession, withDecoyQuery } from "@/app/lib/decoy-session";
import { Button } from "@/components/ui/button";
import ThemeToggle from "./themetoggler";

function BrandLockup() {
  return (
    <div className="flex items-center gap-3">
      <div className="relative">
        <div className="absolute inset-0 rounded-2xl bg-primary/20 blur-xl" />
        <div className="relative flex h-11 w-11 items-center justify-center overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br from-slate-900 via-slate-950 to-black shadow-[0_14px_35px_-18px_rgba(0,0,0,0.9)]">
          <div className="absolute inset-[1px] rounded-[15px] border border-primary/20 bg-[radial-gradient(circle_at_top,_rgba(255,255,255,0.12),_transparent_45%),linear-gradient(160deg,rgba(255,255,255,0.06),rgba(255,255,255,0.01))]" />
          <div className="absolute left-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-cyan-300/90 shadow-[0_0_10px_rgba(103,232,249,0.9)]" />
          <div className="absolute bottom-1.5 right-1.5 h-1.5 w-1.5 rounded-full bg-primary/90 shadow-[0_0_12px_rgba(251,146,60,0.85)]" />
          <Shield className="relative z-10 h-5 w-5 text-white drop-shadow-[0_0_12px_rgba(255,255,255,0.2)]" />
          <Sparkles className="absolute right-1.5 top-1.5 h-3.5 w-3.5 text-primary/90" />
        </div>
      </div>

      <div className="flex min-w-0 flex-col leading-none">
        <span className="text-[0.65rem] font-medium uppercase tracking-[0.34em] text-primary/80">
          AI Defense
        </span>
        <span className="truncate text-lg font-semibold tracking-[0.18em] text-foreground sm:text-xl">
          CYBERKAVACH
        </span>
      </div>
    </div>
  );
}

function HeaderContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const pathname = usePathname();
  
  const isDummy = isDecoySession(searchParams);
  
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const dashboardHomeHref = isDummy ? withDecoyQuery("/dashboard") : "/dashboard";

  useEffect(() => {
    const handleScroll = () => {};
    window.addEventListener("scroll", handleScroll);
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
    });

    return () => unsubscribe();
  }, []);

  const dashboardLinks = [
    { label: "Dashboard", href: dashboardHomeHref },
    { label: "Prompt Injection", href: isDummy ? withDecoyQuery("/dashboard/prompt-injection-detector") : "/dashboard/prompt-injection-detector" },
    { label: "Mails Phishing", href: isDummy ? withDecoyQuery("/dashboard/mails-phishing") : "/dashboard/mails-phishing" },
    { label: "Telegram Detection", href: isDummy ? withDecoyQuery("/dashboard/telegram-detection") : "/dashboard/telegram-detection" },
    { label: "Deepfake Detector", href: isDummy ? withDecoyQuery("/dashboard/deepfake-detector") : "/dashboard/deepfake-detector" },
    { label: "URL Phishing", href: isDummy ? withDecoyQuery("/dashboard/url-phishing-detector") : "/dashboard/url-phishing-detector" },
    { label: "Intrusion Intelligence", href: isDummy ? withDecoyQuery("/dashboard/intrusion-intelligence") : "/dashboard/intrusion-intelligence" },
    { label: "Blockchain", href: isDummy ? withDecoyQuery("/dashboard/blockchain") : "/dashboard/blockchain" },
  ];

  const publicLinks = [
    { label: "Home", href: "/" },
    { label: "Features", href: "/#features" },
    { label: "Detection", href: "/#detection" },
    { label: "Explainable AI", href: "/#explainable-ai" },
  ];

  const handleSignOut = async () => {
    await signOut(auth);
    router.push("/");
  };

  const showAuthLinks = user || isDummy;

  return (
    <header className="fixed top-0 left-0 right-0 z-50 bg-background/50 backdrop-blur-lg border-b border-primary/20">
      <div className="w-full px-4 sm:px-6 lg:px-8 h-20 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-4">
        <Link href="/" className="cursor-pointer shrink-0">
          <BrandLockup />
        </Link>

        <div className="hidden md:block min-w-0 overflow-hidden">
          <nav className="flex items-center justify-center gap-1 lg:gap-3 text-xs lg:text-sm font-medium text-muted-foreground whitespace-nowrap px-2">
            {(showAuthLinks ? dashboardLinks : publicLinks).map((item) => {
              const baseHref = item.href.split("?")[0];
              const isActive =
                pathname === baseHref ||
                (baseHref !== "/dashboard" && pathname.startsWith(`${baseHref}/`));
              return (
                <Link
                  key={item.label}
                  href={item.href}
                  className={`transition-colors px-2 lg:px-3 py-2 rounded-md whitespace-nowrap ${isActive ? 'bg-primary/10 text-primary font-medium' : 'hover:text-primary hover:bg-accent/50'}`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <ThemeToggle />
          {authReady && !user && !isDummy ? (
            <>
              <Button asChild variant="ghost" className="hidden md:inline-flex rounded-full px-6">
                <Link href="/login">Sign in</Link>
              </Button>
              <Button asChild className="hidden md:inline-flex rounded-full px-6 hover:bg-primary/80">
                <Link href="/signup">Sign up</Link>
              </Button>
            </>
          ) : null}
          {(authReady && user) || isDummy ? (
            <div className="flex items-center gap-4">
              <span className="hidden lg:inline-block text-sm font-medium text-muted-foreground">
                {isDummy ? "Guest User" : (user?.displayName || user?.email || "User")}
              </span>
              <Button variant="outline" onClick={handleSignOut} className="hidden md:inline-flex rounded-full px-6">
                Log out
              </Button>
            </div>
          ) : null}
        </div>
      </div>
    </header>
  );
}

export default function Header() {
  return (
    <Suspense fallback={<div className="h-20 bg-background/50 backdrop-blur-lg border-b border-primary/20" />}>
      <HeaderContent />
    </Suspense>
  );
}
