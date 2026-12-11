"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { addDoc, collection } from "firebase/firestore";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Database,
  Link2,
  Loader2,
  ShieldAlert,
  Sparkles,
  TriangleAlert,
} from "lucide-react";
import { submitToBlockchain } from "@/app/lib/blockchain-submission";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { db } from "@/app/lib/firebase";
import { isDecoySession } from "@/app/lib/decoy-session";

type UrlHealth = {
  status: string;
  model_loaded?: boolean;
  xai_loaded?: boolean;
  expected_feature_count?: number;
  expected_feature_columns?: string[];
  error?: string | null;
  detail?: string;
};

type XaiContributor = {
  feature: string;
  impact: number;
  type: string;
  feature_value?: number;
};

type UrlPredictionResponse = {
  url: string;
  html_used: boolean;
  html_warning?: string | null;
  html_diagnostics?: {
    usable?: boolean;
    reason?: string | null;
    title?: string | null;
    tag_count?: number;
    text_length?: number;
  } | null;
  features: Record<string, number>;
  result: {
    label: "LEGITIMATE URL" | "MALICIOUS URL";
    is_legitimate: boolean;
    raw_prediction: number;
    confidence: number | null;
    detection_method?: string;
    heuristic_notes?: string[];
    xai_explanation?: {
      target_class: string;
      contributors?: XaiContributor[];
    } | null;
  };
};

const EXAMPLE_URLS = [
  "https://example.com/login",
  "https://secure-update-check.example/verify123",
  "http://paypa1-security-check.example/login",
];

function formatPercent(value: number | null | undefined) {
  if (value === null || value === undefined) {
    return "N/A";
  }
  return `${(value * 100).toFixed(1)}%`;
}

export default function URLPhishingDetectorPage() {
  const searchParams = useSearchParams();
  const isDummy = isDecoySession(searchParams);

  const [url, setUrl] = useState("");
  const [htmlContent, setHtmlContent] = useState("");
  const [fetchContent, setFetchContent] = useState(true);
  const [timeoutSeconds, setTimeoutSeconds] = useState(10);
  const [health, setHealth] = useState<UrlHealth | null>(null);
  const [healthLoading, setHealthLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<UrlPredictionResponse | null>(null);
  const [decoyVerdict, setDecoyVerdict] = useState<string | null>(null);
  const [blockchainSubmitting, setBlockchainSubmitting] = useState(false);
  const [blockchainStatus, setBlockchainStatus] = useState<string | null>(null);

  useEffect(() => {
    if (isDummy) {
      setHealthLoading(false);
      setHealth({ status: "restricted", model_loaded: false, xai_loaded: false });
      return;
    }

    let isMounted = true;

    async function loadHealth() {
      try {
        const response = await fetch("/api/url-phishing/health", { cache: "no-store" });
        const data = (await response.json()) as UrlHealth;
        if (isMounted) {
          setHealth(data);
        }
      } catch (healthError) {
        if (isMounted) {
          setHealth({
            status: "degraded",
            error: "Unable to load backend health.",
            detail: healthError instanceof Error ? healthError.message : "Unknown error",
          });
        }
      } finally {
        if (isMounted) {
          setHealthLoading(false);
        }
      }
    }

    loadHealth();

    return () => {
      isMounted = false;
    };
  }, [isDummy]);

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

  const sortedFeatures = useMemo(() => {
    if (!result) {
      return [];
    }

    return Object.entries(result.features).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
  }, [result]);

  const topContributors = result?.result.xai_explanation?.contributors ?? [];

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!url.trim()) {
      setError("Enter a URL to analyze.");
      return;
    }

    const payload = {
      url,
      html_content: htmlContent.trim() ? htmlContent : null,
      fetch_content: fetchContent,
      timeout_seconds: timeoutSeconds,
    };

    setSubmitting(true);
    setError(null);
    setResult(null);
    setDecoyVerdict(null);

    if (isDummy) {
      try {
        const classifyResponse = await fetch("/api/classify", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ payload: `${url}\n${htmlContent}` }),
        });

        const analysisData = await classifyResponse.json();

        if (analysisData.error) {
          throw new Error(analysisData.details || analysisData.error);
        }

        const verdict = String(analysisData?.analysis?.verdict ?? analysisData?.message ?? "Unknown");
        const attackType = extractAttackType(analysisData);

        const logRef = await addDoc(collection(db, "input_attacks"), {
          attack_type: attackType ?? "unknown",
          source: "url_phishing_decoy",
          payload: {
            url,
            html_content: htmlContent || null,
          },
          analysis: {
            verdict,
            detected_by: "classify_route",
          },
          classify_response: analysisData,
          timestamp: new Date().toISOString(),
        });

        setDecoyVerdict(`${verdict} (log id: ${logRef.id})`);
      } catch (submitError) {
        setError(submitError instanceof Error ? submitError.message : "Input scan failed.");
      } finally {
        setSubmitting(false);
      }
      return;
    }

    try {
      const response = await fetch("/api/url-phishing/predict", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      const data = (await response.json()) as UrlPredictionResponse & {
        detail?: string | { message?: string; error?: string };
        error?: string;
      };

      if (!response.ok) {
        if (typeof data.detail === "string") {
          setError(data.detail);
        } else if (data.detail && typeof data.detail === "object") {
          setError(data.detail.message ?? data.detail.error ?? "URL analysis failed.");
        } else {
          setError(data.error ?? "URL analysis failed.");
        }
        return;
      }

      setResult(data);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "URL analysis failed.");
    } finally {
      setSubmitting(false);
    }
  }

  const handleSubmitToBlockchain = async () => {
    if (!result || result.result.is_legitimate) return;

    setBlockchainSubmitting(true);
    setBlockchainStatus(null);
    try {
      const response = await submitToBlockchain({
        type: "url",
        source: "URL Phishing Detector",
        data: {
          url: result.url,
          label: result.result.label,
          confidence: result.result.confidence,
          raw_prediction: result.result.raw_prediction,
          detection_method: result.result.detection_method,
          features: result.features,
        },
        timestamp: new Date().toISOString(),
        metadata: {
          html_used: result.html_used,
          xai_enabled: !!result.result.xai_explanation,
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

  const verdictBadge = result?.result.is_legitimate
    ? "border-emerald-700 bg-emerald-950/70 text-emerald-200"
    : "border-red-800 bg-red-950/70 text-red-200";

  return (
    <div className="space-y-8">
      <section className="overflow-hidden rounded-3xl border border-cyan-500/20 bg-[radial-gradient(circle_at_top_left,rgba(34,211,238,0.16),transparent_35%),linear-gradient(135deg,rgba(3,7,18,0.98),rgba(10,15,30,0.96))] p-8 shadow-[0_25px_80px_-35px_rgba(34,211,238,0.38)]">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-3xl space-y-4">
            <Badge className="border-cyan-400/30 bg-cyan-500/15 text-cyan-200">
              URL Phishing Detection
            </Badge>
            <div className="space-y-2">
              <h1 className="text-4xl font-bold tracking-tight text-white">Analyze suspicious URLs against the trained backend model</h1>
              <p className="max-w-2xl text-sm leading-6 text-slate-300">
                Test a live URL, optionally paste HTML for controlled analysis, and inspect the extracted
                features, model confidence, and XAI contributors from the FastAPI URL detection service.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Card className="border-white/10 bg-white/5 backdrop-blur">
              <CardContent className="p-4">
                <p className="text-xs uppercase tracking-[0.24em] text-slate-400">Backend</p>
                <p className="mt-2 text-lg font-semibold text-white">
                  {healthLoading ? "Checking" : health?.status === "active" ? "Ready" : "Degraded"}
                </p>
              </CardContent>
            </Card>
            <Card className="border-white/10 bg-white/5 backdrop-blur">
              <CardContent className="p-4">
                <p className="text-xs uppercase tracking-[0.24em] text-slate-400">Features</p>
                <p className="mt-2 text-lg font-semibold text-white">
                  {healthLoading ? "--" : health?.expected_feature_count ?? 17}
                </p>
              </CardContent>
            </Card>
            <Card className="border-white/10 bg-white/5 backdrop-blur col-span-2 sm:col-span-1">
              <CardContent className="p-4">
                <p className="text-xs uppercase tracking-[0.24em] text-slate-400">XAI</p>
                <p className="mt-2 text-lg font-semibold text-white">
                  {healthLoading ? "--" : health?.xai_loaded ? "Enabled" : "Unavailable"}
                </p>
              </CardContent>
            </Card>
          </div>
        </div>
      </section>

      <div className="grid gap-8 lg:grid-cols-[1.25fr_0.95fr]">
        <Card className="border-gray-800 bg-linear-to-br from-slate-950 via-slate-950 to-slate-900">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-xl text-white">
              <Link2 className="h-5 w-5 text-cyan-400" />
              Analyze A URL
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            <form className="space-y-6" onSubmit={handleSubmit}>
              <div className="space-y-2">
                <label className="text-sm font-medium text-slate-200" htmlFor="url-input">
                  URL
                </label>
                <input
                  id="url-input"
                  type="text"
                  value={url}
                  onChange={(event) => setUrl(event.target.value)}
                  placeholder="https://example.com/login"
                  className="w-full rounded-2xl border border-gray-800 bg-slate-900/80 px-4 py-3 text-sm text-white outline-none transition focus:border-cyan-500/60"
                />
              </div>

              <div className="flex flex-wrap gap-2">
                {EXAMPLE_URLS.map((exampleUrl) => (
                  <button
                    key={exampleUrl}
                    type="button"
                    onClick={() => setUrl(exampleUrl)}
                    className="rounded-full border border-cyan-500/20 bg-cyan-500/10 px-3 py-1 text-xs text-cyan-100 transition hover:bg-cyan-500/20"
                  >
                    {exampleUrl}
                  </button>
                ))}
              </div>

              <div className="rounded-2xl border border-gray-800 bg-slate-900/70 p-4">
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-1">
                    <p className="text-sm font-medium text-slate-100">Fetch live HTML</p>
                    <p className="text-xs leading-5 text-slate-400">
                      Let the backend request the page source automatically when manual HTML is not provided.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setFetchContent((current) => !current)}
                    className={`relative inline-flex h-7 w-14 shrink-0 rounded-full border transition ${
                      fetchContent
                        ? "border-cyan-400/70 bg-cyan-500/20"
                        : "border-gray-700 bg-slate-800"
                    }`}
                    aria-pressed={fetchContent}
                  >
                    <span
                      className={`mt-0.5 ml-0.5 block h-5 w-5 rounded-full bg-white transition ${
                        fetchContent ? "translate-x-6" : "translate-x-0"
                      }`}
                    />
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-sm font-medium text-slate-200" htmlFor="html-content">
                    Optional HTML content
                  </label>
                  <span className="text-xs text-slate-500">
                    Used when live fetch is disabled or you want deterministic testing
                  </span>
                </div>
                <textarea
                  id="html-content"
                  value={htmlContent}
                  onChange={(event) => setHtmlContent(event.target.value)}
                  placeholder="<html><head>...</head><body>...</body></html>"
                  rows={8}
                  className="w-full rounded-2xl border border-gray-800 bg-slate-900/80 px-4 py-3 text-sm text-white outline-none transition focus:border-cyan-500/60"
                />
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium text-slate-200" htmlFor="timeout-seconds">
                  Fetch timeout
                </label>
                <input
                  id="timeout-seconds"
                  min={1}
                  max={30}
                  step={1}
                  type="range"
                  value={timeoutSeconds}
                  onChange={(event) => setTimeoutSeconds(Number(event.target.value))}
                  className="w-full accent-cyan-500"
                />
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>1s</span>
                  <span>{timeoutSeconds}s</span>
                  <span>30s</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <Button type="submit" disabled={submitting} className="h-10 rounded-xl px-5">
                  {submitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ShieldAlert className="mr-2 h-4 w-4" />}
                  {submitting ? (isDummy ? "Scanning input..." : "Analyzing URL...") : (isDummy ? "Scan Input" : "Start URL analysis")}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="h-10 rounded-xl border-gray-700 bg-transparent px-5 text-slate-200 hover:bg-slate-900"
                  onClick={() => {
                    setUrl("");
                    setHtmlContent("");
                    setResult(null);
                    setError(null);
                    setFetchContent(true);
                    setTimeoutSeconds(10);
                  }}
                  disabled={submitting}
                >
                  Clear
                </Button>
              </div>

              {isDummy ? (
                <Alert className="border-yellow-900/60 bg-yellow-950/30 text-yellow-100">
                  <AlertCircle className="h-4 w-4" />
                  <AlertTitle>Currently not available</AlertTitle>
                  <AlertDescription>
                    URL model, feature extraction, and XAI are disabled in decoy mode. Inputs are still classified and logged.
                  </AlertDescription>
                </Alert>
              ) : null}
            </form>

            {decoyVerdict ? (
              <Alert>
                <AlertTitle>Classification verdict</AlertTitle>
                <AlertDescription>{decoyVerdict}</AlertDescription>
              </Alert>
            ) : null}

            {error ? (
              <Alert variant="destructive" className="border-red-900/60 bg-red-950/30 text-red-200">
                <AlertCircle className="h-4 w-4" />
                <AlertTitle>Analysis failed</AlertTitle>
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card className="border-gray-800 bg-linear-to-br from-slate-950 to-slate-900">
            <CardHeader>
              <CardTitle className="text-white">Backend Status</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {healthLoading ? (
                <div className="flex items-center gap-2 text-sm text-slate-400">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Checking URL detection service...
                </div>
              ) : (
                <>
                  <div className="flex items-center gap-2">
                    {health?.status === "active" ? (
                      <CheckCircle2 className="h-5 w-5 text-emerald-400" />
                    ) : (
                      <AlertCircle className="h-5 w-5 text-red-400" />
                    )}
                    <span className="font-medium text-white">
                      {health?.status === "active" ? "Service active" : "Service degraded"}
                    </span>
                  </div>

                  <div className="grid gap-3">
                    <div className="rounded-2xl border border-gray-800 bg-slate-900/70 p-4">
                      <p className="text-xs uppercase tracking-[0.24em] text-slate-500">Model</p>
                      <p className="mt-2 text-sm font-medium text-slate-100">
                        {health?.model_loaded ? "Loaded" : "Unavailable"}
                      </p>
                    </div>
                    <div className="rounded-2xl border border-gray-800 bg-slate-900/70 p-4">
                      <p className="text-xs uppercase tracking-[0.24em] text-slate-500">XAI</p>
                      <p className="mt-2 text-sm font-medium text-slate-100">
                        {health?.xai_loaded ? "Enabled" : "Unavailable"}
                      </p>
                    </div>
                    <div className="rounded-2xl border border-gray-800 bg-slate-900/70 p-4">
                      <p className="text-xs uppercase tracking-[0.24em] text-slate-500">Notes</p>
                      <p className="mt-2 text-sm text-slate-300">
                        The model uses 17 engineered features from the URL and optional HTML content.
                      </p>
                    </div>
                  </div>

                  {health?.error ? (
                    <Alert variant="destructive" className="border-red-900/60 bg-red-950/30 text-red-200">
                      <TriangleAlert className="h-4 w-4" />
                      <AlertTitle>Backend detail</AlertTitle>
                      <AlertDescription>{health.error}</AlertDescription>
                    </Alert>
                  ) : null}
                </>
              )}
            </CardContent>
          </Card>

          <Card className="border-gray-800 bg-linear-to-br from-slate-950 to-slate-900">
            <CardHeader>
              <CardTitle className="text-white">What gets analyzed</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm text-slate-300">
              <p>Protocol, URL length, digits, special characters, reference counts, CSS, JavaScript, images, and description metadata.</p>
              <p>When HTML is available, the backend also checks same-domain versus external references and social network links.</p>
              <p>XAI highlights which extracted features influenced the final legitimacy decision the most.</p>
            </CardContent>
          </Card>
        </div>
      </div>

      {!isDummy && result ? (
        <section className="grid gap-6 xl:grid-cols-[1.05fr_0.95fr]">
          <Card className="border-gray-800 bg-linear-to-br from-slate-950 to-slate-900">
            <CardHeader>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <CardTitle className="text-white">Detection Result</CardTitle>
                  <p className="mt-1 break-all text-sm text-slate-400">{result.url}</p>
                </div>
                <Badge className={verdictBadge}>{result.result.label}</Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid gap-4 md:grid-cols-3">
                <Card className="border-gray-800 bg-slate-900/70">
                  <CardContent className="p-4">
                    <p className="text-xs uppercase tracking-[0.2em] text-slate-500">Confidence</p>
                    <p className="mt-2 text-lg font-semibold text-white">{formatPercent(result.result.confidence)}</p>
                  </CardContent>
                </Card>
                <Card className="border-gray-800 bg-slate-900/70">
                  <CardContent className="p-4">
                    <p className="text-xs uppercase tracking-[0.2em] text-slate-500">HTML used</p>
                    <p className="mt-2 text-lg font-semibold text-white">{result.html_used ? "Yes" : "No"}</p>
                  </CardContent>
                </Card>
                <Card className="border-gray-800 bg-slate-900/70">
                  <CardContent className="p-4">
                    <p className="text-xs uppercase tracking-[0.2em] text-slate-500">Raw prediction</p>
                    <p className="mt-2 text-lg font-semibold text-white">{result.result.raw_prediction}</p>
                  </CardContent>
                </Card>
              </div>

              {(result.result.detection_method || result.html_warning) && (
                <div className="space-y-3">
                  {result.result.detection_method ? (
                    <div className="rounded-2xl border border-gray-800 bg-slate-900/70 p-4">
                      <p className="text-xs uppercase tracking-[0.2em] text-slate-500">Detection method</p>
                      <p className="mt-2 text-sm font-medium text-white">{result.result.detection_method}</p>
                    </div>
                  ) : null}

                  {result.result.heuristic_notes?.length ? (
                    <div className="rounded-2xl border border-cyan-800/60 bg-cyan-950/30 p-4 text-sm text-cyan-100">
                      {result.result.heuristic_notes.map((note) => (
                        <p key={note}>{note}</p>
                      ))}
                    </div>
                  ) : null}

                  {result.html_warning ? (
                    <div className="rounded-2xl border border-yellow-800/60 bg-yellow-950/30 p-4 text-sm text-yellow-100">
                      HTML fetch warning: {result.html_warning}
                    </div>
                  ) : null}
                </div>
              )}

              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-cyan-400" />
                  <h2 className="text-sm font-semibold uppercase tracking-[0.24em] text-slate-400">
                    Top XAI Contributors
                  </h2>
                </div>

                {topContributors.length ? (
                  <div className="space-y-3">
                    {topContributors.slice(0, 6).map((contributor) => (
                      <div
                        key={`${contributor.feature}-${contributor.type}`}
                        className="rounded-2xl border border-gray-800 bg-slate-900/70 p-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="font-medium text-white">{contributor.feature}</p>
                            <p className="text-xs text-slate-400">{contributor.type}</p>
                          </div>
                          <Badge variant="outline" className="border-cyan-700 text-cyan-200">
                            impact {contributor.impact.toFixed(4)}
                          </Badge>
                        </div>
                        {typeof contributor.feature_value === "number" ? (
                          <p className="mt-2 text-xs text-slate-500">feature value: {contributor.feature_value}</p>
                        ) : null}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="rounded-2xl border border-gray-800 bg-slate-900/70 p-4 text-sm text-slate-400">
                    No XAI contributors were returned for this request.
                  </div>
                )}
              </div>

              {!result.result.is_legitimate && (
                <div className="flex flex-col gap-2 pt-4 border-t border-gray-800">
                  <Button
                    variant="outline"
                    onClick={handleSubmitToBlockchain}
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
            </CardContent>
          </Card>

          <Card className="border-gray-800 bg-linear-to-br from-slate-950 to-slate-900">
            <CardHeader>
              <CardTitle className="text-white">Extracted Features</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {sortedFeatures.map(([featureName, featureValue]) => (
                <div
                  key={featureName}
                  className="flex items-center justify-between rounded-2xl border border-gray-800 bg-slate-900/70 px-4 py-3"
                >
                  <span className="text-sm text-slate-300">{featureName}</span>
                  <Badge variant="outline" className="border-gray-700 text-slate-200">
                    {featureValue.toFixed(4)}
                  </Badge>
                </div>
              ))}
            </CardContent>
          </Card>
        </section>
      ) : null}
    </div>
  );
}
