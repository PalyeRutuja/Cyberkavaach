"use client";

import { useState } from "react";
import { AlertTriangle, Database, Mail, RefreshCcw, ShieldAlert, ShieldCheck } from "lucide-react";
import { submitToBlockchain } from "@/app/lib/blockchain-submission";
import { addDoc, collection } from "firebase/firestore";
import { useSearchParams } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { db } from "@/app/lib/firebase";
import { isDecoySession } from "@/app/lib/decoy-session";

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

type GmailResult = {
  id: string;
  threadId?: string | null;
  subject?: string;
  from?: string;
  date?: string;
  snippet?: string;
  analysis?: AnalyzeResponse | null;
};

type GmailFetchResponse = {
  fetched: number;
  analyzedCount: number;
  nextPageToken?: string | null;
  analyzed: GmailResult[];
  errors?: string[];
  error?: string;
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

export default function MailsPhishingPage() {
  const searchParams = useSearchParams();
  const isDummy = isDecoySession(searchParams);

  const [query, setQuery] = useState("newer_than:7d");
  const [maxResults, setMaxResults] = useState(5);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [results, setResults] = useState<GmailResult[]>([]);
  const [nextPageToken, setNextPageToken] = useState<string | null>(null);
  const [decoyInput, setDecoyInput] = useState("");
  const [decoyLoading, setDecoyLoading] = useState(false);
  const [decoyVerdict, setDecoyVerdict] = useState<string | null>(null);
  const [blockchainSubmitting, setBlockchainSubmitting] = useState(false);
  const [blockchainStatus, setBlockchainStatus] = useState<string | null>(null);

  const extractAttackType = (analysisData: unknown): "xss" | "sqli" | null => {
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

    return null;
  };

  const handleSubmitToBlockchain = async (emailResult: GmailResult) => {
    if (!emailResult.analysis?.is_scam) return;

    setBlockchainSubmitting(true);
    setBlockchainStatus(null);
    try {
      const response = await submitToBlockchain({
        type: "phishing",
        source: "Mails Phishing Detector",
        data: {
          subject: emailResult.subject,
          from: emailResult.from,
          snippet: emailResult.snippet,
          is_scam: emailResult.analysis.is_scam,
          risk_score: emailResult.analysis.risk_score,
          category: emailResult.analysis.category,
          confidence: emailResult.analysis.confidence,
          detected_links: emailResult.analysis.detected_links,
          suspicious_keywords: emailResult.analysis.suspicious_keywords,
          recommendation: emailResult.analysis.recommendation,
        },
        timestamp: emailResult.analysis.created_at || new Date().toISOString(),
        metadata: {
          email_id: emailResult.id,
          source_type: "gmail",
          risk_level: emailResult.analysis.risk_score >= 70 ? "high" : emailResult.analysis.risk_score >= 40 ? "medium" : "low",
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

  const handleFetch = async () => {
    setLoading(true);
    setError(null);
    setStatus(null);
    try {
      const response = await fetch("/api/gmail/fetch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: query.trim(),
          maxResults,
          pageToken: nextPageToken || undefined,
        }),
      });

      const data = (await response.json()) as GmailFetchResponse;
      if (!response.ok) {
        throw new Error(data.error || "Failed to fetch Gmail messages.");
      }

      setResults(data.analyzed || []);
      setNextPageToken(data.nextPageToken || null);
      setStatus(`Fetched ${data.fetched} emails. Analyzed ${data.analyzedCount}.`);
      if (data.errors?.length) {
        setError(data.errors.join(" "));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch Gmail messages.");
    } finally {
      setLoading(false);
    }
  };

  const handleDecoyAnalyze = async () => {
    if (!decoyInput.trim()) {
      setError("Enter message content to scan.");
      return;
    }

    setDecoyLoading(true);
    setError(null);
    setStatus(null);
    setDecoyVerdict(null);

    try {
      const classifyResponse = await fetch("/api/classify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ payload: decoyInput }),
      });

      const analysisData = await classifyResponse.json();

      if (analysisData.error) {
        throw new Error(analysisData.details || analysisData.error);
      }

      const verdict = String(analysisData?.analysis?.verdict ?? analysisData?.message ?? "Unknown");
      const attackType = extractAttackType(analysisData);

      const logRef = await addDoc(collection(db, "input_attacks"), {
        attack_type: attackType ?? "unknown",
        source: "mails_phishing_decoy",
        payload: decoyInput,
        analysis: {
          verdict,
          detected_by: "classify_route",
        },
        classify_response: analysisData,
        timestamp: new Date().toISOString(),
      });

      setDecoyVerdict(verdict);
      setStatus(`Input scanned and logged (id: ${logRef.id}).`);
    } catch (scanError) {
      setError(scanError instanceof Error ? scanError.message : "Failed to scan message.");
    } finally {
      setDecoyLoading(false);
    }
  };

  if (isDummy) {
    return (
      <div className="space-y-8">
        <div className="rounded-xl border border-slate-800 bg-linear-to-r from-slate-950 via-slate-900 to-slate-950 p-8">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-2">
              <p className="text-sm uppercase tracking-[0.3em] text-orange-300/70">CyberKavach</p>
              <h1 className="text-3xl font-bold">Gmail Phishing Analyzer</h1>
              <p className="text-muted-foreground">
                Gmail sync is currently unavailable. Use the decoy scanner input below.
              </p>
            </div>
            <Badge className="border-yellow-500/40 bg-yellow-500/10 px-4 py-2 text-yellow-200">
              Integration Unavailable
            </Badge>
          </div>
        </div>

        <Card className="border-slate-800">
          <CardHeader>
            <CardTitle>Decoy Input Scanner</CardTitle>
            <CardDescription>
              Submit suspected email text to run backend classification and log attacker activity.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="decoy-mail-input">Message Content</Label>
              <Input
                id="decoy-mail-input"
                placeholder="Paste suspicious mail content"
                value={decoyInput}
                onChange={(event) => setDecoyInput(event.target.value)}
              />
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Button onClick={handleDecoyAnalyze} disabled={decoyLoading}>
                <RefreshCcw className="mr-2 h-4 w-4" />
                {decoyLoading ? "Scanning..." : "Scan Input"}
              </Button>
              <span className="text-xs text-muted-foreground">
                Classification request is processed through backend security checks.
              </span>
            </div>

            {error ? (
              <Alert variant="destructive">
                <AlertTitle>Scan error</AlertTitle>
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="rounded-xl border border-slate-800 bg-linear-to-r from-slate-950 via-slate-900 to-slate-950 p-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-2">
            <p className="text-sm uppercase tracking-[0.3em] text-orange-300/70">CyberKavach</p>
            <h1 className="text-3xl font-bold">Gmail Phishing Analyzer</h1>
            <p className="text-muted-foreground">
              Pull recent Gmail messages and scan them with the phishing detection model.
            </p>
          </div>
          <Badge className="border-cyan-500/40 bg-cyan-500/10 px-4 py-2 text-cyan-200">
            Gmail Sync Enabled
          </Badge>
        </div>
      </div>

      <Card className="border-slate-800">
        <CardHeader>
          <CardTitle>Fetch Gmail Messages</CardTitle>
          <CardDescription>
            Use a Gmail search query to filter which emails should be analyzed.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 md:grid-cols-3">
            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="query">Gmail Search Query</Label>
              <Input
                id="query"
                placeholder="newer_than:7d subject:(OTP OR urgent)"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="maxResults">Max Results</Label>
              <Input
                id="maxResults"
                type="number"
                min={1}
                max={20}
                value={maxResults}
                onChange={(event) => setMaxResults(Number(event.target.value))}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button onClick={handleFetch} disabled={loading}>
              <RefreshCcw className="mr-2 h-4 w-4" />
              {loading ? "Fetching..." : "Fetch & Analyze"}
            </Button>
            <span className="text-xs text-muted-foreground">
              Requires Gmail OAuth refresh token in `.env.local`.
            </span>
          </div>

          {status && (
            <Alert>
              <AlertTitle>Sync status</AlertTitle>
              <AlertDescription>{status}</AlertDescription>
            </Alert>
          )}

          {error && (
            <Alert variant="destructive">
              <AlertTitle>Sync error</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
        </CardContent>
      </Card>

      <Card className="border-slate-800">
        <CardHeader>
          <CardTitle>Analyzed Emails</CardTitle>
          <CardDescription>Latest emails scanned with the phishing model.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {results.length === 0 ? (
            <p className="text-sm text-muted-foreground">No analyzed emails yet.</p>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {results.map((item) => {
                const analysis = item.analysis;
                const score = analysis?.risk_score ?? 0;
                const tone = riskTone(score);
                const ToneIcon = tone.icon;

                return (
                  <div key={item.id} className="rounded-lg border border-slate-800 bg-slate-950/40 p-4">
                    <div className="mb-3 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-sm">
                        <ToneIcon className="h-4 w-4 text-orange-300" />
                        <span className="font-semibold">{analysis ? `${tone.label} Risk` : "Pending"}</span>
                      </div>
                      {analysis ? (
                        <Badge className={`border ${tone.badge}`}>{score}/100</Badge>
                      ) : (
                        <Badge className="border-slate-700 bg-slate-900/60 text-slate-200">N/A</Badge>
                      )}
                    </div>

                    <div className="space-y-1">
                      <div className="text-sm font-semibold text-slate-200">{item.subject || "No subject"}</div>
                      <div className="text-xs text-muted-foreground">{item.from}</div>
                      <div className="text-xs text-muted-foreground">{item.date}</div>
                    </div>

                    <div className="mt-3 text-xs text-slate-200">{item.snippet}</div>

                    {analysis && (
                      <div className="mt-4 space-y-2 text-xs text-muted-foreground">
                        <div className="flex flex-wrap gap-2">
                          <Badge className="border-slate-700 bg-slate-900/60 text-slate-200">
                            Category: {analysis.category}
                          </Badge>
                          <Badge className="border-slate-700 bg-slate-900/60 text-slate-200">
                            Confidence: {analysis.confidence}%
                          </Badge>
                        </div>
                        <div className="flex items-center gap-2">
                          <Mail className="h-4 w-4 text-cyan-300" />
                          <span>{analysis.recommendation}</span>
                        </div>
                        {analysis.is_scam && (
                          <div className="flex flex-col gap-2 pt-2 border-t border-gray-800">
                            <Button
                              variant="outline"
                              onClick={() => handleSubmitToBlockchain(item)}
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
                      </div>
                    )}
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
