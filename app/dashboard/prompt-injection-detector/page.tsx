"use client";

import { useState, useEffect } from "react";
import { collection, query, orderBy, onSnapshot, limit, QueryConstraint } from "firebase/firestore";
import { db } from "@/app/lib/firebase";
import AIChatbot from "@/app/components/AIChatbot";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { AlertCircle, CheckCircle, AlertTriangle, Database } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { isDecoySession } from "@/app/lib/decoy-session";
import { submitToBlockchain } from "@/app/lib/blockchain-submission";
import { Button } from "@/components/ui/button";

interface PromptLog {
  id: string;
  prompt: string;
  risk: "safe" | "uncertain" | "malicious";
  label: string;
  confidence: number;
  decision_score: number;
  timestamp: string;
  cleaned_prompt: string;
  xai_explanation?: Record<string, unknown>;
}

interface GeminiInsight {
  why_it_happened: string;
  preventive_measures: string[];
}

export default function PromptInjectionDetectorPage() {
  const searchParams = useSearchParams();
  const isDummy = isDecoySession(searchParams);
  
  const [logs, setLogs] = useState<PromptLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedLog, setSelectedLog] = useState<PromptLog | null>(null);
  const [geminiInsights, setGeminiInsights] = useState<Record<string, GeminiInsight>>({});
  const [insightLoadingId, setInsightLoadingId] = useState<string | null>(null);
  const [insightErrors, setInsightErrors] = useState<Record<string, string>>({});
  const [blockchainSubmitting, setBlockchainSubmitting] = useState(false);
  const [blockchainStatus, setBlockchainStatus] = useState<string | null>(null);

  useEffect(() => {
    let unsubscribe: (() => void) | null = null;

    if (isDummy) {
      // For dummy/trapped accounts, show fake loading state
      setTimeout(() => {
        setLogs([]);
        setLoading(false);
      }, 2000);
      return;
    }

    try {
      const constraints: QueryConstraint[] = [
        orderBy("timestamp", "desc"),
        limit(50)
      ];

      const q = query(
        collection(db, "prompt_injection_logs"),
        ...constraints
      );

      unsubscribe = onSnapshot(q, (snapshot) => {
        const logsData = snapshot.docs.map((doc) => ({
          id: doc.id,
          ...doc.data()
        })) as PromptLog[];
        setLogs(logsData);
        setLoading(false);
      });
    } catch (error) {
      console.error("Error fetching logs:", error);
      setTimeout(() => setLoading(false), 0);
    }

    return () => {
      if (unsubscribe) {
        unsubscribe();
      }
    };
  }, [isDummy]);

  useEffect(() => {
    let cancelled = false;

    async function loadInsight() {
      if (!selectedLog?.xai_explanation || geminiInsights[selectedLog.id]) {
        return;
      }

      try {
        setInsightLoadingId(selectedLog.id);
        setInsightErrors((current) => {
          const next = { ...current };
          delete next[selectedLog.id];
          return next;
        });

        const response = await fetch("/api/xai-insights", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            source: "prompt_injection_log",
            prompt: selectedLog.prompt,
            label: selectedLog.label,
            risk: selectedLog.risk,
            confidence: selectedLog.confidence,
            decision_score: selectedLog.decision_score,
            cleaned_prompt: selectedLog.cleaned_prompt,
            xai_explanation: selectedLog.xai_explanation,
          }),
        });

        const data = (await response.json()) as GeminiInsight & {
          error?: string;
          detail?: string;
        };

        if (!response.ok) {
          throw new Error(data.error ?? data.detail ?? "Failed to generate Gemini insights.");
        }

        if (!cancelled) {
          setGeminiInsights((current) => ({
            ...current,
            [selectedLog.id]: {
              why_it_happened: data.why_it_happened,
              preventive_measures: data.preventive_measures,
            },
          }));
        }
      } catch (error) {
        if (!cancelled) {
          setInsightErrors((current) => ({
            ...current,
            [selectedLog.id]:
              error instanceof Error ? error.message : "Failed to generate Gemini insights.",
          }));
        }
      } finally {
        if (!cancelled) {
          setInsightLoadingId((current) => (current === selectedLog.id ? null : current));
        }
      }
    }

    loadInsight();

    return () => {
      cancelled = true;
    };
  }, [geminiInsights, selectedLog]);

  const getRiskIcon = (risk: string) => {
    switch (risk) {
      case "malicious":
        return <AlertCircle className="w-4 h-4 text-red-500" />;
      case "uncertain":
        return <AlertTriangle className="w-4 h-4 text-yellow-500" />;
      case "safe":
        return <CheckCircle className="w-4 h-4 text-green-500" />;
      default:
        return null;
    }
  };

  const getRiskBadge = (risk: string) => {
    switch (risk) {
      case "malicious":
        return <Badge variant="destructive">Malicious</Badge>;
      case "uncertain":
        return <Badge variant="secondary" className="bg-yellow-900/30 text-yellow-200 border-yellow-700">Uncertain</Badge>;
      case "safe":
        return <Badge className="bg-green-900/30 text-green-200 border-green-700">Safe</Badge>;
      default:
        return null;
    }
  };

  const handleSubmitToBlockchain = async (log: PromptLog) => {
    if (log.risk === "safe") return;

    setBlockchainSubmitting(true);
    setBlockchainStatus(null);
    try {
      const response = await submitToBlockchain({
        type: "prompt_injection",
        source: "Prompt Injection Detector",
        data: {
          prompt: log.prompt,
          risk: log.risk,
          label: log.label,
          confidence: log.confidence,
          decision_score: log.decision_score,
          cleaned_prompt: log.cleaned_prompt,
        },
        timestamp: log.timestamp || new Date().toISOString(),
        metadata: {
          log_id: log.id,
          risk_level: log.risk,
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

  return (
    <div className="space-y-8">
      {/* Chatbot Section */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Chatbot takes 2/3 on large screens */}
        <div className="lg:col-span-2 h-180 rounded-lg overflow-hidden border border-gray-800">
          <AIChatbot />
        </div>

        {/* Quick Stats on the side */}
        <div className="space-y-4">
          <Card className="bg-linear-to-br from-slate-900 to-slate-950 border-orange-500/20">
            <CardHeader>
              <CardTitle className="text-lg">Analysis Status</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="text-center py-2">
                <p className="text-3xl font-bold text-orange-500">{logs.length}</p>
                <p className="text-sm text-gray-400">Total Analyses</p>
              </div>
              <div className="grid grid-cols-3 gap-2 pt-2 border-t border-gray-700">
                <div className="text-center">
                  <p className="text-lg font-bold text-green-500">
                    {logs.filter(l => l.risk === "safe").length}
                  </p>
                  <p className="text-xs text-gray-400">Safe</p>
                </div>
                <div className="text-center">
                  <p className="text-lg font-bold text-yellow-500">
                    {logs.filter(l => l.risk === "uncertain").length}
                  </p>
                  <p className="text-xs text-gray-400">Uncertain</p>
                </div>
                <div className="text-center">
                  <p className="text-lg font-bold text-red-500">
                    {logs.filter(l => l.risk === "malicious").length}
                  </p>
                  <p className="text-xs text-gray-400">Malicious</p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Logs Section - Full Width Below */}
      <div className="space-y-4 pt-4 border-t border-gray-800">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Malicious & Uncertain Logs</h2>
          <p className="text-muted-foreground">
            {isDummy
              ? "Currently not available in decoy mode"
              : "Blocked and flagged prompt injection attempts"}
          </p>
        </div>

        {isDummy ? (
          <Card>
            <CardContent className="pt-6">
              <div className="flex items-center justify-center py-8">
                <p className="text-muted-foreground text-sm">Currently not available</p>
              </div>
            </CardContent>
          </Card>
        ) : loading ? (
          <Card>
            <CardContent className="pt-6">
              <div className="flex items-center justify-center py-8">
                <p className="text-muted-foreground">Loading logs...</p>
              </div>
            </CardContent>
          </Card>
        ) : (
          <>
            {(() => {
              const flaggedLogs = logs.filter(l => l.risk === "malicious" || l.risk === "uncertain");
              return flaggedLogs.length === 0 ? (
                <Card>
                  <CardContent className="pt-6">
                    <div className="flex items-center justify-center py-8">
                      <p className="text-muted-foreground">✅ No malicious or uncertain prompts detected yet. Keep analyzing!</p>
                    </div>
                  </CardContent>
                </Card>
              ) : (
                <div className="space-y-3">
                  {flaggedLogs.map((log) => (
                    <Card
                      key={log.id}
                      className="cursor-pointer hover:shadow-lg transition-all duration-300 border-gray-800 hover:border-gray-700"
                      onClick={() => setSelectedLog(selectedLog?.id === log.id ? null : log)}
                    >
                      <CardHeader className="pb-3">
                        <div className="flex items-start justify-between gap-4">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 mb-2">
                              {getRiskIcon(log.risk)}
                              <span className="font-mono text-sm truncate text-gray-300">
                                {log.prompt.substring(0, 60)}...
                              </span>
                            </div>
                            <div className="flex items-center gap-2 flex-wrap">
                              {getRiskBadge(log.risk)}
                              <Badge variant="outline" className="text-xs">
                                {(log.confidence * 100).toFixed(1)}% confidence
                              </Badge>
                              <span className="text-xs text-gray-500">
                                {new Date(log.timestamp).toLocaleString()}
                              </span>
                            </div>
                          </div>
                        </div>
                      </CardHeader>

	                      {selectedLog?.id === log.id && (
	                        <CardContent className="space-y-4 pt-0 border-t border-gray-800">
                          <div className="space-y-3">
                            <div>
                              <h4 className="text-sm font-semibold text-gray-200 mb-2">Original Prompt</h4>
                              <p className="text-sm bg-gray-900/50 rounded p-3 text-gray-300 wrap-break-word font-mono">
                                {log.prompt}
                              </p>
                            </div>

                            <div className="grid grid-cols-2 gap-4">
                              <div>
                                <h4 className="text-sm font-semibold text-gray-200 mb-1">Classification</h4>
                                <p className="text-sm text-gray-400">{log.label}</p>
                              </div>
                              <div>
                                <h4 className="text-sm font-semibold text-gray-200 mb-1">Decision Score</h4>
                                <p className="text-sm text-gray-400">{log.decision_score?.toFixed(4) ?? "N/A"}</p>
                              </div>
                            </div>

                            <div>
                              <h4 className="text-sm font-semibold text-gray-200 mb-2">Cleaned Prompt</h4>
                              <p className="text-sm bg-gray-900/50 rounded p-3 text-gray-300 wrap-break-word font-mono">
                                {log.cleaned_prompt}
                              </p>
                            </div>

	                            {log.xai_explanation && (
	                              <div>
	                                <h4 className="text-sm font-semibold text-gray-200 mb-2">XAI Explanation</h4>
                                <details className="text-sm">
                                  <summary className="cursor-pointer text-gray-400 hover:text-gray-300">
                                    View detailed explanation
                                  </summary>
                                  <pre className="mt-2 text-xs bg-gray-900/50 rounded p-3 overflow-auto max-h-48 text-gray-400">
                                    {JSON.stringify(log.xai_explanation, null, 2)}
	                                  </pre>
	                                </details>
	                              </div>
	                            )}

                            {(log.risk === "malicious" || log.risk === "uncertain") && (
                              <div className="flex flex-col gap-2 pt-2 border-t border-gray-800">
                                <Button
                                  variant="outline"
                                  onClick={() => handleSubmitToBlockchain(log)}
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

                            {log.xai_explanation && (
                              <div className="space-y-3 rounded-lg border border-orange-500/20 bg-orange-950/10 p-4">
                                <div className="flex items-center justify-between gap-3">
                                  <h4 className="text-sm font-semibold text-orange-200">
                                    Explanatory Layer
                                  </h4>
                                  {insightLoadingId === log.id ? (
                                    <span className="text-xs text-orange-300">Generating...</span>
                                  ) : null}
                                </div>

                                {geminiInsights[log.id] ? (
                                  <div className="space-y-3 text-sm text-gray-300">
                                    <div>
                                      <h5 className="mb-1 text-xs font-semibold uppercase tracking-wide text-orange-300">
                                        Why It Happened
                                      </h5>
                                      <p>{geminiInsights[log.id].why_it_happened}</p>
                                    </div>

                                    <div>
                                      <h5 className="mb-1 text-xs font-semibold uppercase tracking-wide text-orange-300">
                                        Preventive Measures
                                      </h5>
                                      <ul className="space-y-2 text-sm text-gray-300">
                                        {geminiInsights[log.id].preventive_measures.map((measure) => (
                                          <li key={measure} className="rounded bg-gray-900/40 px-3 py-2">
                                            {measure}
                                          </li>
                                        ))}
                                      </ul>
                                    </div>
                                  </div>
                                ) : insightErrors[log.id] ? (
                                  <p className="text-sm text-red-300">{insightErrors[log.id]}</p>
                                ) : (
                                  <p className="text-sm text-gray-400">
                                    Gemini will summarize the likely cause and prevention guidance for this XAI evidence.
                                  </p>
                                )}
                              </div>
                            )}

	                            <div className="text-xs text-gray-500 pt-2 border-t border-gray-800">
	                              Log ID: {log.id}
                            </div>
                          </div>
                        </CardContent>
                      )}
                    </Card>
                  ))}
                </div>
              );
            })()} 
          </>
        )}
      </div>
    </div>
  );
}
