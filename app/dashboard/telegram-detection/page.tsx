"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, Link as LinkIcon, MessageCircle, ShieldCheck, ShieldAlert, RefreshCcw, Database } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { submitToBlockchain } from "@/app/lib/blockchain-submission";

type AnalyzeResponse = {
  message: string;
  is_scam: boolean;
  risk_score: number;
  category: string;
  confidence: number;
  recommendation: string;
  detected_links: string[];
  suspicious_keywords: string[];
  link_flags: Record<string, string[]>;
  source: string;
  created_at: string;
};

type RecentResponse = {
  items: AnalyzeResponse[];
};

const backendUrl =
  (process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:8000").replace(/\/$/, "");
const analyzePostUrl = `${backendUrl}/analyze/`;
const recentUrl = `${backendUrl}/analyze/recent?limit=8`;

type TelegramFetchResponse = {
  fetched: number;
  matchedCount?: number;
  analyzedCount: number;
  analyzed: AnalyzeResponse[];
  availableChats?: Array<{
    chat_id: string;
    chat_type: string;
    title: string | null;
    username: string | null;
    preview: string;
  }>;
  errors?: string[];
  nextOffset?: number | null;
  error?: string;
};

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const highlightText = (text: string, keywords: string[]) => {
  if (!keywords.length) return text;
  const unique = Array.from(new Set(keywords));
  const pattern = new RegExp(`(${unique.map(escapeRegExp).join("|")})`, "gi");
  return text.split(pattern).map((part, index) => {
    const isMatch = unique.some((keyword) => keyword.toLowerCase() === part.toLowerCase());
    if (isMatch) {
      return (
        <mark key={`${part}-${index}`} className="rounded bg-yellow-500/20 px-1 text-yellow-200">
          {part}
        </mark>
      );
    }
    return <span key={`${part}-${index}`}>{part}</span>;
  });
};

const formatDate = (value: string) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString();
};

const riskTone = (score: number) => {
  if (score >= 70) {
    return {
      label: "High",
      badge: "bg-red-500/20 text-red-300 border-red-500/30",
      bar: "bg-red-500",
      icon: ShieldAlert,
    };
  }
  if (score >= 40) {
    return {
      label: "Medium",
      badge: "bg-yellow-500/20 text-yellow-200 border-yellow-500/30",
      bar: "bg-yellow-400",
      icon: AlertTriangle,
    };
  }
  return {
    label: "Low",
    badge: "bg-emerald-500/20 text-emerald-200 border-emerald-500/30",
    bar: "bg-emerald-400",
    icon: ShieldCheck,
  };
};

export default function TelegramDetectionPage() {
  const [message, setMessage] = useState("");
  const [result, setResult] = useState<AnalyzeResponse | null>(null);
  const [recent, setRecent] = useState<AnalyzeResponse[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recentError, setRecentError] = useState<string | null>(null);
  const [botToken, setBotToken] = useState("");
  const [botUsername, setBotUsername] = useState("");
  const [chatId, setChatId] = useState("");
  const [fetching, setFetching] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [fetchStatus, setFetchStatus] = useState<string | null>(null);
  const [availableChats, setAvailableChats] = useState<TelegramFetchResponse["availableChats"]>([]);
  const [updateOffset, setUpdateOffset] = useState<number | null>(null);
  const [blockchainSubmitting, setBlockchainSubmitting] = useState(false);
  const [blockchainStatus, setBlockchainStatus] = useState<string | null>(null);

  const fetchRecent = useCallback(async () => {
    try {
      const response = await fetch(recentUrl, { cache: "no-store" });
      if (!response.ok) {
        throw new Error("Failed to load recent threats.");
      }
      const data = (await response.json()) as RecentResponse;
      setRecent(data.items || []);
      setRecentError(null);
    } catch (err) {
      setRecentError(err instanceof Error ? err.message : "Failed to load recent threats.");
    }
  }, []);

  const handleSubmitToBlockchain = async (analysisResult: AnalyzeResponse) => {
    if (!analysisResult.is_scam) return;
    
    setBlockchainSubmitting(true);
    setBlockchainStatus(null);
    try {
      const response = await submitToBlockchain({
        type: "phishing",
        source: "Telegram Detection",
        data: {
          message: analysisResult.message,
          risk_score: analysisResult.risk_score,
          category: analysisResult.category,
          confidence: analysisResult.confidence,
          detected_links: analysisResult.detected_links,
          suspicious_keywords: analysisResult.suspicious_keywords,
          recommendation: analysisResult.recommendation,
        },
        timestamp: analysisResult.created_at || new Date().toISOString(),
        metadata: {
          source_type: "telegram",
          risk_level: analysisResult.risk_score >= 70 ? "high" : analysisResult.risk_score >= 40 ? "medium" : "low",
        },
      });

      if (response.success) {
        setBlockchainStatus(`Submitted to blockchain! Threat ID: ${response.threatId?.slice(0, 16)}...`);
      } else {
        setBlockchainStatus(`Failed: ${response.error}`);
      }
    } catch (err) {
      setBlockchainStatus("Failed to submit to blockchain");
    } finally {
      setBlockchainSubmitting(false);
    }
  };

  useEffect(() => {
    fetchRecent();
  }, [fetchRecent]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    setBotToken(localStorage.getItem("ck_bot_token") || "");
    setBotUsername(localStorage.getItem("ck_bot_username") || "");
    setChatId(localStorage.getItem("ck_chat_id") || "");
    const storedOffset = localStorage.getItem("ck_update_offset");
    if (storedOffset) {
      const parsed = Number(storedOffset);
      if (!Number.isNaN(parsed)) {
        setUpdateOffset(parsed);
      }
    }
  }, []);

  const saveTelegramSettings = () => {
    if (typeof window === "undefined") return;
    localStorage.setItem("ck_bot_token", botToken);
    localStorage.setItem("ck_bot_username", botUsername);
    localStorage.setItem("ck_chat_id", chatId);
    setFetchStatus("Telegram settings saved locally.");
  };

  const handleFetchTelegram = async () => {
    if (!botToken.trim() || !chatId.trim()) {
      setFetchError("Bot token and chat ID are required to fetch messages.");
      return;
    }

    setFetching(true);
    setFetchError(null);
    setFetchStatus(null);
    try {
      const response = await fetch("/api/telegram/fetch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token: botToken.trim(),
          chatId: chatId.trim(),
          botUsername: botUsername.trim() || undefined,
          offset: updateOffset || undefined,
        }),
      });

      const data = (await response.json()) as TelegramFetchResponse;
      if (!response.ok) {
        throw new Error(data.error || "Failed to fetch Telegram messages.");
      }

      if (typeof data.nextOffset === "number") {
        setUpdateOffset(data.nextOffset);
        if (typeof window !== "undefined") {
          localStorage.setItem("ck_update_offset", String(data.nextOffset));
        }
      }
      setAvailableChats(data.availableChats || []);

      if (data.analyzed?.length) {
        setResult(data.analyzed[0]);
      }
      if (data.analyzedCount > 0) {
        setFetchStatus(
          `Fetched ${data.fetched} updates. Matched ${data.matchedCount ?? data.analyzedCount} messages and analyzed ${data.analyzedCount}.`
        );
      } else if ((data.matchedCount ?? 0) > 0) {
        setFetchStatus(
          `Fetched ${data.fetched} updates. Matched ${data.matchedCount} messages, but none produced an analysis result.`
        );
      } else {
        setFetchStatus(
          `Fetched ${data.fetched} updates, but none matched this chat. Check the chat ID, bot username, and whether the bot received recent messages.`
        );
      }
      if (data.errors?.length) {
        setFetchError(data.errors.join(" "));
      }
      fetchRecent();
    } catch (err) {
      setFetchError(err instanceof Error ? err.message : "Failed to fetch Telegram messages.");
    } finally {
      setFetching(false);
    }
  };

  const handleAnalyze = async () => {
    if (!message.trim()) {
      setError("Please enter a message to analyze.");
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const response = await fetch(analyzePostUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message, source: "dashboard" }),
      });

      if (!response.ok) {
        const details = await response.json().catch(() => ({}));
        throw new Error(details?.detail?.message || details?.detail || "Analysis failed.");
      }

      const data = (await response.json()) as AnalyzeResponse;
      setResult(data);
      setMessage("");
      fetchRecent();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Analysis failed.");
    } finally {
      setLoading(false);
    }
  };

  const highlightedMessage = useMemo(() => {
    if (!result) return null;
    return highlightText(result.message, result.suspicious_keywords || []);
  }, [result]);

  return (
    <div className="space-y-8">
      <div className="rounded-xl border border-slate-800 bg-gradient-to-r from-slate-950 via-slate-900 to-slate-950 p-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-2">
            <p className="text-sm uppercase tracking-[0.3em] text-orange-300/70">CyberKavach</p>
            <h1 className="text-3xl font-bold">Phishing Analyzer</h1>
            <p className="text-muted-foreground">
              Analyze suspicious messages from Telegram or the dashboard using the unified detection engine.
            </p>
          </div>
          <Badge className="border-cyan-500/40 bg-cyan-500/10 px-4 py-2 text-cyan-200">
            Telegram Sync Enabled
          </Badge>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.15fr_0.85fr]">
        <Card className="border-slate-800">
          <CardHeader>
            <CardTitle>Analyze a Message</CardTitle>
            <CardDescription>Paste an SMS, chat, or link-heavy message to scan.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <textarea
              className="min-h-[150px] w-full rounded-lg border border-slate-700 bg-slate-950/60 p-4 text-sm text-slate-100 outline-none transition focus:border-orange-400 focus:ring-2 focus:ring-orange-400/30"
              placeholder="Paste suspicious message here..."
              value={message}
              onChange={(event) => setMessage(event.target.value)}
            />
            {error && (
              <Alert variant="destructive">
                <AlertTitle>Analysis error</AlertTitle>
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
            <div className="flex flex-wrap items-center gap-3">
              <Button onClick={handleAnalyze} disabled={loading}>
                {loading ? "Analyzing..." : "Analyze"}
              </Button>
              <span className="text-xs text-muted-foreground">
                Results will automatically sync with Telegram alerts.
              </span>
            </div>
          </CardContent>
        </Card>

        <Card className="border-slate-800">
          <CardHeader>
            <CardTitle>Live Guidance</CardTitle>
            <CardDescription>What to look for in suspicious messages.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm text-muted-foreground">
            <div className="flex items-start gap-3">
              <MessageCircle className="mt-1 h-4 w-4 text-cyan-300" />
              <p>Unexpected urgency, threats, or prizes are common phishing traits.</p>
            </div>
            <div className="flex items-start gap-3">
              <LinkIcon className="mt-1 h-4 w-4 text-yellow-300" />
              <p>Shortened or non-HTTPS links often indicate malicious redirection.</p>
            </div>
            <div className="flex items-start gap-3">
              <ShieldAlert className="mt-1 h-4 w-4 text-red-300" />
              <p>Never share OTPs, PINs, or credentials over chat.</p>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card className="border-slate-800">
        <CardHeader>
          <CardTitle>Telegram Sync Settings</CardTitle>
          <CardDescription>
            Provide your bot token and the chat ID to pull messages directly from Telegram.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 md:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor="botToken">Bot Token</Label>
              <Input
                id="botToken"
                type="password"
                placeholder="123456:ABC..."
                value={botToken}
                onChange={(event) => setBotToken(event.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="botUsername">Bot Username (optional)</Label>
              <Input
                id="botUsername"
                placeholder="@YourBot"
                value={botUsername}
                onChange={(event) => setBotUsername(event.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="chatId">Chat ID</Label>
              <Input
                id="chatId"
                placeholder="e.g. 123456789"
                value={chatId}
                onChange={(event) => setChatId(event.target.value)}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button variant="outline" onClick={saveTelegramSettings}>
              Save Settings
            </Button>
            <Button onClick={handleFetchTelegram} disabled={fetching}>
              <RefreshCcw className="mr-2 h-4 w-4" />
              {fetching ? "Fetching..." : "Fetch Latest Messages"}
            </Button>
            <span className="text-xs text-muted-foreground">
              This uses Telegram getUpdates. Ensure no webhook is active.
            </span>
          </div>

          {fetchStatus && (
            <Alert>
              <AlertTitle>Sync status</AlertTitle>
              <AlertDescription>{fetchStatus}</AlertDescription>
            </Alert>
          )}

          {fetchError && (
            <Alert variant="destructive">
              <AlertTitle>Sync error</AlertTitle>
              <AlertDescription>{fetchError}</AlertDescription>
            </Alert>
          )}

          {availableChats && availableChats.length > 0 && (
            <div className="space-y-2 rounded-lg border border-slate-800 bg-slate-950/40 p-4">
              <h3 className="text-sm font-semibold text-slate-200">Detected chats from recent updates</h3>
              <div className="grid gap-3 md:grid-cols-2">
                {availableChats.map((chat) => (
                  <div key={chat.chat_id} className="rounded-md border border-slate-800 bg-slate-900/50 p-3 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge className="border-slate-700 bg-slate-900/60 text-slate-200">{chat.chat_type}</Badge>
                      <span className="font-mono text-cyan-200">{chat.chat_id}</span>
                    </div>
                    <div className="mt-2 text-slate-200">
                      {chat.title || chat.username || "Untitled chat"}
                    </div>
                    {chat.username && (
                      <div className="mt-1 text-muted-foreground">@{chat.username}</div>
                    )}
                    {chat.preview && (
                      <div className="mt-2 line-clamp-2 text-muted-foreground">{chat.preview}</div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {result && (
        <Card className="border-slate-800">
          <CardHeader>
            <CardTitle>Analysis Result</CardTitle>
            <CardDescription>Latest message classification from the AI engine.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="flex flex-wrap items-center gap-3">
              <Badge className={`border ${riskTone(result.risk_score).badge}`}>
                {riskTone(result.risk_score).label} Risk
              </Badge>
              <Badge className="border-slate-700 bg-slate-900/60 text-slate-200">
                Category: {result.category}
              </Badge>
              <Badge className="border-slate-700 bg-slate-900/60 text-slate-200">
                Confidence: {result.confidence}%
              </Badge>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between text-sm text-muted-foreground">
                <span>Risk score</span>
                <span>{result.risk_score}/100</span>
              </div>
              <div className="h-2 w-full rounded-full bg-slate-800">
                <div
                  className={`h-2 rounded-full ${riskTone(result.risk_score).bar}`}
                  style={{ width: `${result.risk_score}%` }}
                />
              </div>
            </div>

            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-4 text-sm leading-relaxed text-slate-100">
              {highlightedMessage}
            </div>

            <Alert>
              <AlertTitle>Recommendation</AlertTitle>
              <AlertDescription>{result.recommendation}</AlertDescription>
            </Alert>

            {result.is_scam && (
              <div className="flex flex-col gap-2">
                <Button
                  variant="outline"
                  onClick={() => handleSubmitToBlockchain(result)}
                  disabled={blockchainSubmitting}
                  className="border-orange-500/50 text-orange-400 hover:bg-orange-950 w-fit"
                >
                  <Database className="mr-2 h-4 w-4" />
                  {blockchainSubmitting ? "Submitting..." : "Submit to Blockchain"}
                </Button>
                {blockchainStatus && (
                  <p className={`text-xs ${blockchainStatus.includes("Submitted") ? "text-green-400" : "text-red-400"}`}>
                    {blockchainStatus}
                  </p>
                )}
              </div>
            )}

            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-slate-200">Suspicious keywords</h3>
                <div className="flex flex-wrap gap-2">
                  {result.suspicious_keywords.length ? (
                    result.suspicious_keywords.map((keyword) => (
                      <Badge key={keyword} className="border-yellow-500/30 bg-yellow-500/10 text-yellow-200">
                        {keyword}
                      </Badge>
                    ))
                  ) : (
                    <span className="text-xs text-muted-foreground">No high-risk keywords detected.</span>
                  )}
                </div>
              </div>
              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-slate-200">Detected links</h3>
                <div className="space-y-2 text-xs text-slate-200">
                  {result.detected_links.length ? (
                    result.detected_links.map((link) => (
                      <div key={link} className="rounded-md border border-slate-800 bg-slate-900/50 p-2">
                        <div className="truncate">{link}</div>
                        {result.link_flags?.[link]?.length ? (
                          <div className="mt-1 flex flex-wrap gap-1">
                            {result.link_flags[link].map((flag) => (
                              <Badge key={flag} className="border-red-500/30 bg-red-500/10 text-red-200">
                                {flag.replace("_", " ")}
                              </Badge>
                            ))}
                          </div>
                        ) : (
                          <div className="mt-1 text-muted-foreground">No risky patterns flagged.</div>
                        )}
                      </div>
                    ))
                  ) : (
                    <span className="text-xs text-muted-foreground">No links detected.</span>
                  )}
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      <Card className="border-slate-800">
        <CardHeader>
          <CardTitle>Recent Threats</CardTitle>
          <CardDescription>Latest analyzed messages from Telegram and the dashboard.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {recentError && (
            <Alert variant="destructive">
              <AlertTitle>Recent feed warning</AlertTitle>
              <AlertDescription>{recentError}</AlertDescription>
            </Alert>
          )}
          {recent.length === 0 ? (
            <p className="text-sm text-muted-foreground">No recent threats logged yet.</p>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {recent.map((item) => {
                const tone = riskTone(item.risk_score);
                const ToneIcon = tone.icon;
                return (
                  <div
                    key={`${item.created_at}-${item.message.slice(0, 20)}`}
                    className="rounded-lg border border-slate-800 bg-slate-950/40 p-4"
                  >
                    <div className="mb-3 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-sm">
                        <ToneIcon className="h-4 w-4 text-orange-300" />
                        <span className="font-semibold">{tone.label} Risk</span>
                      </div>
                      <Badge className={`border ${tone.badge}`}>{item.risk_score}/100</Badge>
                    </div>
                    <p className="max-h-16 overflow-hidden text-xs text-slate-200">{item.message}</p>
                    <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      <Badge className="border-slate-700 bg-slate-900/60 text-slate-200">
                        {item.source === "telegram" ? "Telegram" : "Dashboard"}
                      </Badge>
                      <Badge className="border-slate-700 bg-slate-900/60 text-slate-200">
                        {item.category}
                      </Badge>
                      <span>{formatDate(item.created_at)}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
