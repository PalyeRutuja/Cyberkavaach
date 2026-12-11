"use client";

import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Mail, MessageCircle, Video, Zap, Link as LinkIcon, BarChart3, Layers, ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { auth } from "@/app/lib/firebase";
import { Button } from "@/components/ui/button";
import { isDecoySession, withDecoyQuery } from "@/app/lib/decoy-session";

const detectorCards = [
  {
    id: 1,
    title: "Mails Phishing Detection",
    description: "Detect phishing attacks in email messages",
    icon: Mail,
    href: "/dashboard/mails-phishing",
    color: "from-blue-500 to-blue-600"
  },
  {
    id: 2,
    title: "Phishing Analyzer",
    description: "Analyze Telegram and dashboard messages for threats",
    icon: MessageCircle,
    href: "/dashboard/telegram-detection",
    color: "from-cyan-500 to-cyan-600"
  },
  {
    id: 3,
    title: "Deepfake Content Detector",
    description: "Identify deepfake images and videos",
    icon: Video,
    href: "/dashboard/deepfake-detector",
    color: "from-purple-500 to-purple-600"
  },
  {
    id: 4,
    title: "Prompt Injection Detector",
    description: "Detect and analyze prompt injection attacks",
    icon: Zap,
    href: "/dashboard/prompt-injection-detector",
    color: "from-orange-500 to-orange-600"
  },
  {
    id: 5,
    title: "URL Phishing Detector",
    description: "Identify malicious and phishing URLs",
    icon: LinkIcon,
    href: "/dashboard/url-phishing-detector",
    color: "from-red-500 to-red-600"
  },
  {
    id: 6,
    title: "Intrusion Intelligence Dashboard",
    description: "Monitor and analyze network intrusions",
    icon: BarChart3,
    href: "/dashboard/intrusion-intelligence",
    color: "from-green-500 to-green-600"
  },
  {
    id: 7,
    title: "Blockchain Threat Ledger",
    description: "Cryptographically sealed threat transactions on Hoodi testnet",
    icon: Layers,
    href: "/dashboard/blockchain",
    color: "from-orange-500 to-amber-600"
  },
  {
    id: 8,
    title: "Admin Panel",
    description: "View encrypted threats, verify Merkle proofs, and manage detections",
    icon: ShieldCheck,
    href: "/dashboard/admin",
    color: "from-indigo-500 to-purple-600"
  }
];

export default function DashboardPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const isDummy = isDecoySession(searchParams);
  
  const [userName, setUserName] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const getModuleHref = (href: string) => (isDummy ? withDecoyQuery(href) : href);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (user) {
        setUserName(user.displayName || user.email?.split("@")[0] || "User");
        setUserEmail(user.email);
        setLoading(false);
      } else if (isDummy) {
        // Decoy session: allow access without real auth
        setUserName(null);
        setUserEmail(null);
        setLoading(false);
      } else {
        // Redirect to login if not authenticated
        router.push("/login");
      }
    });

    return () => unsubscribe();
  }, [router, isDummy]);

  const handleLogout = async () => {
    setIsLoggingOut(true);
    try {
      await signOut(auth);
      router.push("/login");
    } catch (error) {
      console.error("Logout error:", error);
      setIsLoggingOut(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="space-y-4 text-center">
          <div className="w-12 h-12 border-4 border-orange-500/30 border-t-orange-500 rounded-full animate-spin mx-auto"></div>
          <p className="text-gray-400">Loading security dashboard...</p>
        </div>
      </div>
    );
  }

  // In decoy mode, keep navigation available but mark tools as limited.
  if (!userEmail && isDummy) {
    return (
      <div className="space-y-8">
        <div className="bg-linear-to-r from-slate-900 via-slate-800 to-slate-900 rounded-xl p-8 border border-orange-500/20">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h1 className="text-4xl font-bold tracking-tight mb-2">
                Welcome, <span className="bg-linear-to-r from-orange-400 to-orange-600 bg-clip-text text-transparent">Administrator</span>!
              </h1>
              <p className="text-gray-400 flex items-center gap-2">
                <span className="w-2 h-2 bg-green-500 rounded-full animate-pulse"></span>
                Restricted decoy environment active
              </p>
            </div>
          </div>
        </div>

        <div>
          <h2 className="text-2xl font-bold tracking-tight mb-2">Security Tools</h2>
          <p className="text-muted-foreground">Tool pages are accessible. Some integrations are intentionally unavailable.</p>
        </div>

        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {detectorCards.map((card) => {
            const Icon = card.icon;
            return (
              <Link key={card.id} href={getModuleHref(card.href)}>
                <Card className="h-full hover:shadow-xl transition-all duration-300 cursor-pointer hover:border-orange-500/50 hover:scale-105 overflow-hidden group border-gray-800">
                  <div className={`h-1 bg-linear-to-r ${card.color}`}></div>
                  <CardHeader>
                    <div className={`w-12 h-12 rounded-lg bg-linear-to-br ${card.color} flex items-center justify-center mb-4 group-hover:shadow-lg group-hover:shadow-orange-500/20 transition-all`}>
                      <Icon className="w-6 h-6 text-white" />
                    </div>
                    <CardTitle className="group-hover:text-orange-400 transition-colors">{card.title}</CardTitle>
                    <CardDescription>{card.description}</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    <Badge variant="secondary" className="bg-yellow-900/30 text-yellow-200">
                      Limited mode
                    </Badge>
                    <div className="text-sm text-muted-foreground flex items-center gap-2 group-hover:text-orange-400 transition-colors">
                      <span>Open tool</span>
                      <span className="group-hover:translate-x-1 transition-transform">→</span>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </div>
      </div>
    );
  }

  if (!userEmail) {
    return null; // Will redirect via useRouter
  }

  return (
    <div className="space-y-8">
      {/* Header Section with User Greeting */}
      <div className="bg-linear-to-r from-slate-900 via-slate-800 to-slate-900 rounded-xl p-8 border border-orange-500/20">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h1 className="text-4xl font-bold tracking-tight mb-2">
              Welcome back, <span className="bg-linear-to-r from-orange-400 to-orange-600 bg-clip-text text-transparent">{userName}</span>!
            </h1>
            <p className="text-gray-400 flex items-center gap-2">
              <span className="w-2 h-2 bg-green-500 rounded-full animate-pulse"></span>
              Your security dashboard is ready
            </p>
          </div>
          <Button
            onClick={handleLogout}
            disabled={isLoggingOut}
            variant="outline"
            className="border-red-500/50 text-red-400 hover:bg-red-950 hover:text-red-300"
          >
            {isLoggingOut ? "Logging out..." : "Logout"}
          </Button>
        </div>

        {/* Stats Row */}
        <div className="grid grid-cols-3 gap-4 mt-6 pt-6 border-t border-gray-700">
          <div>
            <p className="text-2xl font-bold text-orange-500">6</p>
            <p className="text-sm text-gray-400">Security Tools</p>
          </div>
          <div>
            <p className="text-2xl font-bold text-green-500">Active</p>
            <p className="text-sm text-gray-400">System Status</p>
          </div>
          <div>
            <p className="text-sm text-gray-400">{userEmail}</p>
            <p className="text-sm text-gray-500">Account</p>
          </div>
        </div>
      </div>

      {/* Section Title */}
      <div>
        <h2 className="text-2xl font-bold tracking-tight mb-2">Security Detection Tools</h2>
        <p className="text-muted-foreground">
          Choose a security tool to analyze and protect against various threats
        </p>
      </div>

      {/* Cards Grid */}
      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
        {detectorCards.map((card) => {
          const Icon = card.icon;
          return (
            <Link key={card.id} href={getModuleHref(card.href)}>
              <Card className="h-full hover:shadow-xl transition-all duration-300 cursor-pointer hover:border-orange-500/50 hover:scale-105 overflow-hidden group border-gray-800">
                {/* Gradient Top Bar */}
                <div className={`h-1 bg-linear-to-r ${card.color}`}></div>

                <CardHeader>
                  <div className={`w-12 h-12 rounded-lg bg-linear-to-br ${card.color} flex items-center justify-center mb-4 group-hover:shadow-lg group-hover:shadow-orange-500/20 transition-all`}>
                    <Icon className="w-6 h-6 text-white" />
                  </div>
                  <CardTitle className="group-hover:text-orange-400 transition-colors">{card.title}</CardTitle>
                  <CardDescription>{card.description}</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="text-sm text-muted-foreground flex items-center gap-2 group-hover:text-orange-400 transition-colors">
                    <span>Access tool</span>
                    <span className="group-hover:translate-x-1 transition-transform">→</span>
                  </div>
                </CardContent>
              </Card>
            </Link>
          );
        })}
      </div>

      {/* Footer Info */}
      <div className="bg-linear-to-r from-cyan-950/20 to-blue-950/20 border border-cyan-500/20 rounded-lg p-6 text-center">
        <p className="text-sm text-gray-400">
          All detection results are monitored and logged for your security. 
          <br />
          Need help? Check the documentation or contact support.
        </p>
      </div>
    </div>
  );
}
