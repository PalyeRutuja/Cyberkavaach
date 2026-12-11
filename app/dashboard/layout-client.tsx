"use client";

import { useSearchParams, useRouter, usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";

import { auth } from "@/app/lib/firebase";
import { isDecoySession } from "@/app/lib/decoy-session";

type AuthState = {
  isLoading: boolean;
  isAuthenticated: boolean;
  user: { displayName?: string | null; email?: string | null } | null;
};

export default function DashboardLayoutClient({ children }: { children: React.ReactNode }) {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const isDummy = isDecoySession(searchParams);
  const router = useRouter();
  const mainRef = useRef<HTMLElement | null>(null);

  const [authState, setAuthState] = useState<AuthState>({
    isLoading: true,
    isAuthenticated: false,
    user: null,
  });

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (isDummy) {
        setAuthState({
          isLoading: false,
          isAuthenticated: true,
          user: null,
        });
      } else if (user) {
        setAuthState({
          isLoading: false,
          isAuthenticated: true,
          user: user,
        });
      } else {
        setAuthState({
          isLoading: false,
          isAuthenticated: false,
          user: null,
        });
        router.push("/login");
      }
    });

    return () => unsubscribe();
  }, [isDummy, router]);

  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0, left: 0, behavior: "auto" });
  }, [pathname, searchParams]);

  if (authState.isLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-background">
        <div className="space-y-4 text-center">
          <div className="w-12 h-12 border-4 border-orange-500/30 border-t-orange-500 rounded-full animate-spin mx-auto"></div>
          <p className="text-gray-400">Initializing security dashboard...</p>
        </div>
      </div>
    );
  }

  if (!authState.isAuthenticated && !isDummy) {
    return null;
  }

  return (
    <div className="flex min-h-screen bg-background flex-col">
      <main ref={mainRef} className="relative flex-1 overflow-y-auto p-8">
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/60 px-6 py-4">
            <div className="space-y-1">
              <p className="text-xs uppercase tracking-[0.25em] text-orange-300/70">
                Active Session
              </p>
              <p className="text-lg font-semibold text-slate-100">
                {isDummy
                  ? "Guest User"
                  : authState.user?.displayName || authState.user?.email || "User"}
              </p>
              {!isDummy && authState.user?.email && (
                <p className="text-xs text-muted-foreground">{authState.user.email}</p>
              )}
            </div>
            <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs text-emerald-200">
              Logged in
            </span>
          </div>
          {children}
        </div>
      </main>
    </div>
  );
}
