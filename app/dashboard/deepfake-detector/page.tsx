"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { AlertCircle, CheckCircle2, ImageIcon, Loader2, Mic, Upload, Video, Database } from "lucide-react";
import { submitToBlockchain } from "@/app/lib/blockchain-submission";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { isDecoySession } from "@/app/lib/decoy-session";

type DetectorMode = "video" | "image" | "audio";

type DeepfakeHealth = {
  status: string;
  image_model?: { name: string; loaded: boolean; error: string | null };
  video_model?: { name: string; loaded: boolean; error: string | null };
  audio_model?: { name: string; loaded: boolean; error: string | null };
  cuda?: boolean;
  error?: string;
  detail?: string;
};

type GenericResult = Record<string, unknown> & {
  filename?: string;
  is_fake?: boolean;
  verdict?: string;
  prediction?: string;
  deepfake_score?: number;
  confidence?: number;
};

const MODE_META = {
  video: {
    label: "Video",
    accept: "video/*,.mp4,.avi,.mov,.mkv,.webm,.m4v",
    endpoint: "/api/deepfake/video",
    helper: "Samples frames and aggregates a final verdict.",
    icon: Video,
    extensions: [".mp4", ".avi", ".mov", ".mkv", ".webm", ".m4v"],
  },
  image: {
    label: "Image",
    accept: "image/*,.png,.jpg,.jpeg,.webp",
    endpoint: "/api/deepfake/image",
    helper: "Single-image AI generation detection.",
    icon: ImageIcon,
    extensions: [".png", ".jpg", ".jpeg", ".webp"],
  },
  audio: {
    label: "Audio",
    accept: "audio/*,.wav,.mp3,.ogg,.flac,.m4a,.aac,.opus",
    endpoint: "/api/deepfake/audio",
    helper: "Voice spoof and synthetic speech detection.",
    icon: Mic,
    extensions: [".wav", ".mp3", ".ogg", ".flac", ".m4a", ".aac", ".opus"],
  },
} as const;

function formatPercent(value?: number | null) {
  if (typeof value !== "number") {
    return "N/A";
  }
  return `${(value * 100).toFixed(1)}%`;
}

function getScore(result: GenericResult | null) {
  if (!result) {
    return 0;
  }
  if (typeof result.deepfake_score === "number") {
    return result.deepfake_score;
  }
  if (typeof result.confidence === "number") {
    return result.confidence;
  }
  return 0;
}

export default function DeepfakeDetectorPage() {
  const searchParams = useSearchParams();
  const isDummy = isDecoySession(searchParams);

  const resultSectionRef = useRef<HTMLElement | null>(null);
  const [mode, setMode] = useState<DetectorMode>("video");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [health, setHealth] = useState<DeepfakeHealth | null>(null);
  const [healthLoading, setHealthLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<GenericResult | null>(null);
  const [maxFrames, setMaxFrames] = useState(20);
  const [useFaceCrop, setUseFaceCrop] = useState(true);
  const [audioThreshold, setAudioThreshold] = useState(0.35);
  const [blockchainSubmitting, setBlockchainSubmitting] = useState(false);
  const [blockchainStatus, setBlockchainStatus] = useState<string | null>(null);

  const activeMode = MODE_META[mode];
  const score = getScore(result);
  const verdictLabel = typeof result?.prediction === "string" ? result.prediction : result?.verdict;

  useEffect(() => {
    let isMounted = true;

    async function loadHealth() {
      try {
        const response = await fetch("/api/deepfake/health", { cache: "no-store" });
        const data = (await response.json()) as DeepfakeHealth;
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
  }, []);

  useEffect(() => {
    setSelectedFile(null);
    setPreviewUrl(null);
    setResult(null);
    setError(null);
  }, [mode]);

  useEffect(() => {
    if (!selectedFile) {
      setPreviewUrl(null);
      return;
    }
    const objectUrl = URL.createObjectURL(selectedFile);
    setPreviewUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [selectedFile]);

  useEffect(() => {
    if (!result) {
      return;
    }

    resultSectionRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  }, [result]);

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    setSelectedFile(event.target.files?.[0] ?? null);
    setResult(null);
    setError(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedFile) {
      setError(`Choose a ${mode} file before starting analysis.`);
      return;
    }

    const formData = new FormData();
    formData.append("file", selectedFile);

    let requestUrl: string = activeMode.endpoint;
    if (mode === "video") {
      requestUrl = `${requestUrl}?max_frames=${maxFrames}&use_face_crop=${useFaceCrop}`;
    }
    if (mode === "audio") {
      requestUrl = `${requestUrl}?threshold=${audioThreshold}`;
    }

    setSubmitting(true);
    setError(null);
    setResult(null);

    try {
      const response = await fetch(requestUrl, {
        method: "POST",
        body: formData,
      });
      const data = (await response.json()) as GenericResult & {
        error?: string;
        detail?: string;
      };
      if (!response.ok) {
        setError(data.error ?? data.detail ?? "Analysis failed.");
        return;
      }
      setResult(data);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Analysis failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitToBlockchain = async () => {
    if (!result || !result.is_fake) return;
    
    setBlockchainSubmitting(true);
    setBlockchainStatus(null);
    try {
      const response = await submitToBlockchain({
        type: "deepfake",
        source: "Deepfake Detector",
        data: {
          filename: result.filename,
          verdict: result.verdict || result.prediction,
          confidence: score,
          mode: mode,
          ...result,
        },
        timestamp: new Date().toISOString(),
        metadata: {
          media_type: mode,
          risk_level: score > 0.7 ? "high" : score > 0.4 ? "medium" : "low",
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

  if (isDummy) {
    return (
      <div className="space-y-6">
        <div className="rounded-xl border border-yellow-500/30 bg-yellow-500/10 p-6">
          <h1 className="text-2xl font-bold text-yellow-200">Deepfake Content Detector</h1>
          <p className="mt-2 text-sm text-yellow-100/80">Cannot fetch currently.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <section className="rounded-3xl border border-orange-500/20 bg-[radial-gradient(circle_at_top_left,rgba(251,146,60,0.18),transparent_35%),linear-gradient(135deg,rgba(15,23,42,0.98),rgba(2,6,23,0.96))] p-8 shadow-[0_25px_80px_-35px_rgba(251,146,60,0.45)]">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-3xl space-y-4">
            <Badge className="border-orange-400/30 bg-orange-500/15 text-orange-200">
              Deepfake Detection Suite
            </Badge>
            <div className="space-y-2">
              <h1 className="text-4xl font-bold tracking-tight text-white">Analyze image, video, or audio</h1>
              <p className="max-w-2xl text-sm leading-6 text-slate-300">
                The backend supports three detectors, so this dashboard now lets you choose the right media type before uploading.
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
                <p className="text-xs uppercase tracking-[0.24em] text-slate-400">GPU</p>
                <p className="mt-2 text-lg font-semibold text-white">
                  {healthLoading ? "--" : health?.cuda ? "Enabled" : "CPU"}
                </p>
              </CardContent>
            </Card>
            <Card className="border-white/10 bg-white/5 backdrop-blur col-span-2 sm:col-span-1">
              <CardContent className="p-4">
                <p className="text-xs uppercase tracking-[0.24em] text-slate-400">Modes</p>
                <p className="mt-2 text-lg font-semibold text-white">3</p>
              </CardContent>
            </Card>
          </div>
        </div>
      </section>

      <div className="grid gap-8 lg:grid-cols-[1.35fr_0.9fr]">
        <Card className="border-gray-800 bg-linear-to-br from-slate-950 via-slate-950 to-slate-900">
          <CardHeader>
            <CardTitle className="text-xl text-white">Select Detector</CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="grid gap-3 md:grid-cols-3">
              {(Object.entries(MODE_META) as [DetectorMode, (typeof MODE_META)[DetectorMode]][]).map(([key, item]) => {
                const Icon = item.icon;
                const isActive = key === mode;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setMode(key)}
                    className={`rounded-2xl border p-4 text-left transition ${
                      isActive ? "border-orange-400/60 bg-orange-500/10" : "border-gray-800 bg-slate-900/70"
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className="rounded-xl border border-orange-400/20 bg-orange-500/10 p-2">
                        <Icon className="h-5 w-5 text-orange-300" />
                      </div>
                      <div>
                        <p className="font-medium text-white">{item.label}</p>
                        <p className="text-xs text-slate-400">{item.helper}</p>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            <form className="space-y-6" onSubmit={handleSubmit}>
              <label className="block rounded-2xl border border-dashed border-orange-500/35 bg-orange-500/5 p-6 transition hover:border-orange-400/60 hover:bg-orange-500/10">
                <input accept={activeMode.accept} className="hidden" onChange={handleFileChange} type="file" />
                <div className="flex flex-col items-center justify-center gap-3 text-center">
                  <div className="rounded-full border border-orange-400/30 bg-orange-500/10 p-3">
                    <Upload className="h-6 w-6 text-orange-300" />
                  </div>
                  <div>
                    <p className="font-medium text-white">Drop a {mode} file here or click to browse</p>
                    <p className="mt-1 text-sm text-slate-400">
                      Supported: {activeMode.extensions.join(", ")}
                    </p>
                  </div>
                  {selectedFile ? (
                    <Badge className="border-emerald-500/30 bg-emerald-500/15 text-emerald-200">
                      {selectedFile.name}
                    </Badge>
                  ) : null}
                </div>
              </label>

              {mode === "video" ? (
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-slate-200" htmlFor="max-frames">Frames to sample</label>
                    <input
                      id="max-frames"
                      min={5}
                      max={64}
                      step={1}
                      type="range"
                      value={maxFrames}
                      onChange={(event) => setMaxFrames(Number(event.target.value))}
                      className="w-full accent-orange-500"
                    />
                    <div className="flex items-center justify-between text-xs text-slate-400">
                      <span>5</span>
                      <span>{maxFrames}</span>
                      <span>64</span>
                    </div>
                  </div>
                  <div className="rounded-2xl border border-gray-800 bg-slate-900/70 p-4">
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <p className="text-sm font-medium text-slate-100">Face crop</p>
                        <p className="text-xs text-slate-400">Crop detected faces before scoring.</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setUseFaceCrop((current) => !current)}
                        className={`relative inline-flex h-7 w-14 shrink-0 rounded-full border transition ${
                          useFaceCrop ? "border-orange-400/70 bg-orange-500/20" : "border-gray-700 bg-slate-800"
                        }`}
                        aria-pressed={useFaceCrop}
                      >
                        <span
                          className={`mt-0.5 ml-0.5 block h-5 w-5 rounded-full bg-white transition ${
                            useFaceCrop ? "translate-x-6" : "translate-x-0"
                          }`}
                        />
                      </button>
                    </div>
                  </div>
                </div>
              ) : null}

              {mode === "audio" ? (
                <div className="space-y-2 rounded-2xl border border-gray-800 bg-slate-900/70 p-4">
                  <label className="text-sm font-medium text-slate-200" htmlFor="audio-threshold">Decision threshold</label>
                  <input
                    id="audio-threshold"
                    min={0.1}
                    max={0.95}
                    step={0.01}
                    type="range"
                    value={audioThreshold}
                    onChange={(event) => setAudioThreshold(Number(event.target.value))}
                    className="w-full accent-orange-500"
                  />
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span>0.10</span>
                    <span>{audioThreshold.toFixed(2)}</span>
                    <span>0.95</span>
                  </div>
                </div>
              ) : null}

              <div className="flex flex-wrap items-center gap-3">
                <Button type="submit" disabled={submitting || !selectedFile} className="h-10 rounded-xl px-5">
                  {submitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                  {submitting ? `Analyzing ${mode}...` : `Start ${mode} analysis`}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="h-10 rounded-xl border-gray-700 bg-transparent px-5 text-slate-200 hover:bg-slate-900"
                  onClick={() => {
                    setSelectedFile(null);
                    setResult(null);
                    setError(null);
                  }}
                  disabled={submitting}
                >
                  Clear
                </Button>
              </div>
            </form>

            {previewUrl ? (
              <div className="space-y-3">
                <h2 className="text-sm font-semibold uppercase tracking-[0.24em] text-slate-400">Preview</h2>
                <div className="overflow-hidden rounded-2xl border border-gray-800 bg-black">
                  {mode === "video" ? <video className="max-h-105 w-full bg-black" controls src={previewUrl} /> : null}
                  {mode === "image" ? (
                    <Image
                      src={previewUrl}
                      alt="Preview"
                      width={1200}
                      height={900}
                      unoptimized
                      className="max-h-105 w-full object-contain"
                    />
                  ) : null}
                  {mode === "audio" ? <div className="p-6"><audio className="w-full" controls src={previewUrl} /></div> : null}
                </div>
              </div>
            ) : null}

            {error ? (
              <Alert variant="destructive" className="border-red-900/60 bg-red-950/30 text-red-200">
                <AlertCircle className="h-4 w-4" />
                <AlertTitle>Analysis failed</AlertTitle>
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}

            {result ? (
              <Alert className="border-emerald-900/60 bg-emerald-950/20 text-emerald-100">
                <CheckCircle2 className="h-4 w-4 text-emerald-300" />
                <AlertTitle>Detection result ready</AlertTitle>
                <AlertDescription>
                  {verdictLabel ?? "Result"} for {result.filename ?? "uploaded file"} with score {formatPercent(score)}.
                  Detailed metrics are shown below.
                </AlertDescription>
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
                  Checking deepfake service health...
                </div>
              ) : (
                <>
                  <div className="flex items-center gap-2">
                    {health?.status === "active" ? <CheckCircle2 className="h-5 w-5 text-emerald-400" /> : <AlertCircle className="h-5 w-5 text-red-400" />}
                    <span className="font-medium text-white">
                      {health?.status === "active" ? "Service active" : "Service degraded"}
                    </span>
                  </div>
                  <div className="grid gap-3">
                    <div className="rounded-2xl border border-gray-800 bg-slate-900/70 p-4">
                      <p className="text-xs uppercase tracking-[0.24em] text-slate-500">Video model</p>
                      <p className="mt-2 text-sm font-medium text-slate-100">{health?.video_model?.loaded ? health.video_model.name : "Unavailable"}</p>
                    </div>
                    <div className="rounded-2xl border border-gray-800 bg-slate-900/70 p-4">
                      <p className="text-xs uppercase tracking-[0.24em] text-slate-500">Image model</p>
                      <p className="mt-2 text-sm font-medium text-slate-100">{health?.image_model?.loaded ? health.image_model.name : "Unavailable"}</p>
                    </div>
                    <div className="rounded-2xl border border-gray-800 bg-slate-900/70 p-4">
                      <p className="text-xs uppercase tracking-[0.24em] text-slate-500">Audio model</p>
                      <p className="mt-2 text-sm font-medium text-slate-100">{health?.audio_model?.loaded ? health.audio_model.name : "Unavailable"}</p>
                    </div>
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {result ? (
        <section ref={resultSectionRef} className="grid gap-6 xl:grid-cols-[1.15fr_0.85fr]">
          <Card className="border-gray-800 bg-linear-to-br from-slate-950 to-slate-900">
            <CardHeader>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <CardTitle className="text-white">Detection Result</CardTitle>
                  <p className="mt-1 text-sm text-slate-400">{result.filename ?? "Uploaded file"}</p>
                </div>
                <Badge className={result.is_fake ? "bg-red-950/70 text-red-200 border-red-800" : "bg-emerald-950/70 text-emerald-200 border-emerald-800"}>
                  {verdictLabel ?? "Result"}
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="space-y-3">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-slate-400">Score</span>
                  <span className="font-medium text-white">{formatPercent(score)}</span>
                </div>
                <div className="h-3 overflow-hidden rounded-full bg-slate-800">
                  <div
                    className={`h-full rounded-full ${result.is_fake ? "bg-linear-to-r from-red-500 to-orange-400" : "bg-linear-to-r from-emerald-500 to-cyan-400"}`}
                    style={{ width: `${Math.min(100, Math.max(0, score * 100))}%` }}
                  />
                </div>
              </div>

              {mode === "video" && result.video_info ? (
                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                  <Card className="border-gray-800 bg-slate-900/70"><CardContent className="p-4"><p className="text-xs uppercase tracking-[0.2em] text-slate-500">Risk</p><p className="mt-2 text-lg font-semibold text-white">{String(result.risk_level ?? "N/A")}</p></CardContent></Card>
                  <Card className="border-gray-800 bg-slate-900/70"><CardContent className="p-4"><p className="text-xs uppercase tracking-[0.2em] text-slate-500">Frames</p><p className="mt-2 text-lg font-semibold text-white">{String((result.analysis as { frames_sampled?: number } | undefined)?.frames_sampled ?? "N/A")}</p></CardContent></Card>
                  <Card className="border-gray-800 bg-slate-900/70"><CardContent className="p-4"><p className="text-xs uppercase tracking-[0.2em] text-slate-500">Resolution</p><p className="mt-2 text-lg font-semibold text-white">{String((result.video_info as { resolution?: string }).resolution ?? "N/A")}</p></CardContent></Card>
                  <Card className="border-gray-800 bg-slate-900/70"><CardContent className="p-4"><p className="text-xs uppercase tracking-[0.2em] text-slate-500">Duration</p><p className="mt-2 text-lg font-semibold text-white">{String((result.video_info as { duration_sec?: number }).duration_sec ?? "N/A")}s</p></CardContent></Card>
                </div>
              ) : null}

              {mode === "image" && result.image_size ? (
                <div className="grid gap-4 md:grid-cols-3">
                  <Card className="border-gray-800 bg-slate-900/70"><CardContent className="p-4"><p className="text-xs uppercase tracking-[0.2em] text-slate-500">Width</p><p className="mt-2 text-lg font-semibold text-white">{String((result.image_size as number[])[0])} px</p></CardContent></Card>
                  <Card className="border-gray-800 bg-slate-900/70"><CardContent className="p-4"><p className="text-xs uppercase tracking-[0.2em] text-slate-500">Height</p><p className="mt-2 text-lg font-semibold text-white">{String((result.image_size as number[])[1])} px</p></CardContent></Card>
                  <Card className="border-gray-800 bg-slate-900/70"><CardContent className="p-4"><p className="text-xs uppercase tracking-[0.2em] text-slate-500">Model</p><p className="mt-2 truncate text-sm font-semibold text-white">{String(result.model ?? "N/A")}</p></CardContent></Card>
                </div>
              ) : null}

              {mode === "audio" && result.breakdown ? (
                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                  <Card className="border-gray-800 bg-slate-900/70"><CardContent className="p-4"><p className="text-xs uppercase tracking-[0.2em] text-slate-500">Risk</p><p className="mt-2 text-lg font-semibold text-white">{String(result.risk_level ?? "N/A")}</p></CardContent></Card>
                  <Card className="border-gray-800 bg-slate-900/70"><CardContent className="p-4"><p className="text-xs uppercase tracking-[0.2em] text-slate-500">Threshold</p><p className="mt-2 text-lg font-semibold text-white">{String(result.threshold_used ?? "N/A")}</p></CardContent></Card>
                  <Card className="border-gray-800 bg-slate-900/70"><CardContent className="p-4"><p className="text-xs uppercase tracking-[0.2em] text-slate-500">ML score</p><p className="mt-2 text-lg font-semibold text-white">{formatPercent((result.breakdown as { ml_model_score?: number }).ml_model_score)}</p></CardContent></Card>
                  <Card className="border-gray-800 bg-slate-900/70"><CardContent className="p-4"><p className="text-xs uppercase tracking-[0.2em] text-slate-500">Acoustic score</p><p className="mt-2 text-lg font-semibold text-white">{formatPercent((result.breakdown as { acoustic_score?: number }).acoustic_score)}</p></CardContent></Card>
                </div>
              ) : null}

              {result.is_fake && (
                <div className="flex flex-col gap-2 pt-4 border-t border-gray-800"
                >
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
              <CardTitle className="text-white">Raw Response</CardTitle>
            </CardHeader>
            <CardContent>
              <pre className="max-h-130 overflow-auto rounded-2xl border border-gray-800 bg-slate-900/70 p-4 text-xs text-slate-300">
                {JSON.stringify(result, null, 2)}
              </pre>
            </CardContent>
          </Card>
        </section>
      ) : null}
    </div>
  );
}
