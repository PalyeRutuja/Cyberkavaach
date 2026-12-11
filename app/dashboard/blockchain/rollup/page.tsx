"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import {
  ArrowLeft, Layers, CheckCircle2, Clock, ExternalLink,
  ChevronRight, Loader2, Plus, AlertCircle, X, Copy, Check
} from "lucide-react";
import { THREATS, ONCHAIN_BATCHES, CONTRACT_ADDRESS, HOODI_EXPLORER } from "../data";
import { loadDetectedThreats, saveDetectedThreats, markThreatsBatched, DetectedThreat } from "../threat-store";

// ── Merkle tree (real SHA-256 via Web Crypto) ──────────────────────
async function sha256hex(data: string): Promise<string> {
  const buf = new TextEncoder().encode(data);
  const hash = await crypto.subtle.digest("SHA-256", buf);
  return Array.from(new Uint8Array(hash)).map(b => b.toString(16).padStart(2, "0")).join("");
}

async function sha256pair(a: string, b: string): Promise<string> {
  // Sort for canonical ordering (matches OpenZeppelin)
  const [left, right] = a <= b ? [a, b] : [b, a];
  const combined = left + right;
  const buf = new Uint8Array(combined.match(/.{2}/g)!.map(h => parseInt(h, 16)));
  const hash = await crypto.subtle.digest("SHA-256", buf);
  return Array.from(new Uint8Array(hash)).map(b => b.toString(16).padStart(2, "0")).join("");
}

async function buildMerkleRoot(leafHashes: string[]): Promise<string> {
  if (leafHashes.length === 0) throw new Error("No leaves");
  let level = leafHashes.map(h => h.replace("0x", ""));
  // Pad to power of 2
  while (level.length & (level.length - 1)) level.push(level[level.length - 1]);
  while (level.length > 1) {
    const next: string[] = [];
    for (let i = 0; i < level.length; i += 2) {
      next.push(await sha256pair(level[i], level[i + 1]));
    }
    level = next;
  }
  return "0x" + level[0];
}

// ── Types ─────────────────────────────────────────────────────────
interface LocalBatch {
  id: string;
  batchIndex: number;
  startBlock: number;
  endBlock: number;
  txCount: number;
  merkleRoot: string;
  status: "pending" | "onchain" | "failed";
  timestamp: string;
  txHash?: string;
  blockNumber?: number;
  txIds: number[];
  threatCounts: number[];
  error?: string;
}

const STORAGE_KEY = "cyberkavach_batches_v2";
const STEPS = ["Create Batch", "Build Merkle Tree", "Submit to Hoodi"];

// ── Page ──────────────────────────────────────────────────────────
export default function RollupBatchesPage() {
  const [localBatches, setLocalBatches] = useState<LocalBatch[]>([]);
  const [detectedThreats, setDetectedThreats] = useState<DetectedThreat[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [startBlock, setStartBlock] = useState(1);
  const [endBlock, setEndBlock] = useState(100);
  const [batchSize, setBatchSize] = useState(50);
  const [isCreating, setIsCreating] = useState(false);
  const [currentStep, setCurrentStep] = useState(0);
  const [successInfo, setSuccessInfo] = useState<{ batchId: string; merkleRoot: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [submitting, setSubmitting] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Load from localStorage on mount
  useEffect(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) setLocalBatches(JSON.parse(stored));
    } catch {}
    setDetectedThreats(loadDetectedThreats());
  }, []);

  // Save to localStorage whenever batches change
  function saveBatches(batches: LocalBatch[]) {
    setLocalBatches(batches);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(batches)); } catch {}
  }

  const allOnchainIds = new Set(
    ONCHAIN_BATCHES.flatMap((_, i) => Array.from({ length: ONCHAIN_BATCHES[i].txCount }, (_, j) => j + 1))
  );
  const localBatchedIds = new Set(localBatches.flatMap(b => b.txIds));
  const allBatchedIds = new Set([...allOnchainIds, ...localBatchedIds]);
  const unbatchedCount = THREATS.filter(t => !allBatchedIds.has(t.id)).length;
  const sealedCount = ONCHAIN_BATCHES.reduce((s, b) => s + b.txCount, 0);

  async function handleCreateBatch() {
    setIsCreating(true);
    setError(null);
    setSuccessInfo(null);
    setCurrentStep(1);

    try {
      // Prefer real detected threats, fall back to dummy data
      const freshDetected = loadDetectedThreats().filter(t => t.status === "unbatched");
      setDetectedThreats(loadDetectedThreats());

      let leafHashes: string[] = [];
      let txIds: number[] = [];
      let isRealDetection = false;

      if (freshDetected.length > 0) {
        // Use real detected fakes from deepfake detector
        const selected = freshDetected.slice(0, batchSize);
        leafHashes = selected.map(t => t.leafHash);
        txIds = selected.map((_, i) => 1000 + i); // synthetic IDs for real detections
        isRealDetection = true;

        const threatCounts_ = [
          selected.filter(t => t.type === "deepfake").length,
          selected.filter(t => t.type === "phishing").length,
          selected.filter(t => t.type === "prompt_injection").length,
          selected.filter(t => t.type === "honeypot").length,
        ];

        const batchIdx_ = ONCHAIN_BATCHES.length + localBatches.length;
        const batchId_ = `batch_${batchIdx_}_${Date.now()}`;

        setCurrentStep(2);
        const merkleRoot_ = await buildMerkleRoot(leafHashes);

        const newBatch_: LocalBatch = {
          id: batchId_,
          batchIndex: batchIdx_,
          startBlock, endBlock,
          txCount: selected.length,
          merkleRoot: merkleRoot_,
          status: "pending",
          timestamp: new Date().toISOString(),
          txIds,
          threatCounts: threatCounts_,
        };

        saveBatches([...localBatches, newBatch_]);
        markThreatsBatched(selected.map(t => t.id), batchId_);
        setDetectedThreats(loadDetectedThreats());
        setSuccessInfo({ batchId: batchId_, merkleRoot: merkleRoot_ });
        setShowForm(false);
        setCurrentStep(3);

        try {
          const res = await fetch("/api/blockchain/submit-batch", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ merkleRoot: merkleRoot_ }),
          });
          if (res.ok) {
            const data = await res.json();
            if (data.txHash) {
              saveBatches([...localBatches, { ...newBatch_, status: "onchain", txHash: data.txHash, blockNumber: data.blockNumber }]);
            }
          }
        } catch {}

        setIsCreating(false);
        setTimeout(() => setCurrentStep(0), 4000);
        return;
      }

      // Fall back to dummy threats
      const candidates = THREATS.filter(t =>
        t.blockId >= startBlock &&
        t.blockId <= endBlock &&
        !allBatchedIds.has(t.id)
      ).slice(0, batchSize);

      if (candidates.length === 0) {
        setError("No unbatched transactions found in that block range.");
        setIsCreating(false);
        setCurrentStep(0);
        return;
      }

      // Build merkle root
      setCurrentStep(2);
      const leaves = candidates.map(t => t.leafHash);
      const merkleRoot = await buildMerkleRoot(leaves);

      const threatCounts = [
        candidates.filter(t => t.type === "deepfake").length,
        candidates.filter(t => t.type === "phishing").length,
        candidates.filter(t => t.type === "prompt_injection").length,
        candidates.filter(t => t.type === "honeypot").length,
      ];

      const batchIdx = ONCHAIN_BATCHES.length + localBatches.length;
      const batchId = `batch_${batchIdx}_${Date.now()}`;

      const newBatch: LocalBatch = {
        id: batchId,
        batchIndex: batchIdx,
        startBlock,
        endBlock,
        txCount: candidates.length,
        merkleRoot,
        status: "pending",
        timestamp: new Date().toISOString(),
        txIds: candidates.map(t => t.id),
        threatCounts,
      };

      // Save immediately as pending
      saveBatches([...localBatches, newBatch]);
      setSuccessInfo({ batchId, merkleRoot });
      setShowForm(false);

      // Step 3: Submit to Hoodi
      setCurrentStep(3);
      try {
        const res = await fetch("/api/blockchain/submit-batch", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ merkleRoot }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data.txHash) {
            saveBatches([
              ...localBatches,
              { ...newBatch, status: "onchain", txHash: data.txHash, blockNumber: data.blockNumber }
            ]);
          }
        }
      } catch {
        // Stays as pending — that's fine
      }

    } catch (err: any) {
      setError(err.message || "Failed to create batch");
    } finally {
      setIsCreating(false);
      setTimeout(() => setCurrentStep(0), 4000);
    }
  }

  async function handleSubmitToHoodi(batch: LocalBatch) {
    setSubmitting(batch.id);
    setSubmitError(null);
    try {
      const res = await fetch("/api/blockchain/submit-batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          merkleRoot: batch.merkleRoot,
        }),
      });
      const data = await res.json();
      if (data.txHash) {
        const updated = localBatches.map(b =>
          b.id === batch.id
            ? { ...b, status: "onchain" as const, txHash: data.txHash, blockNumber: data.blockNumber }
            : b
        );
        saveBatches(updated);
      } else {
        setSubmitError(data.error || "Submission failed — check backend is running");
      }
    } catch (e: any) {
      setSubmitError("API not reachable: " + e.message);
    } finally {
      setSubmitting(null);
    }
  }

  const allBatches = [
    ...ONCHAIN_BATCHES.map((b, idx) => ({
      id: `batch-${idx}`,
      batchIndex: idx,
      startBlock: 1,
      endBlock: 1,
      txCount: b.txCount,
      merkleRoot: b.merkleRoot,
      status: "onchain" as const,
      timestamp: b.timestamp,
      txHash: b.txHash,
      blockNumber: b.block,
      txIds: Array.from({ length: b.txCount }, (_, i) => i + 1),
      threatCounts: [2, 2, 2, 2],
      error: undefined,
    })),
    ...localBatches,
  ];

  return (
    <div className="min-h-screen text-white space-y-6">

      {/* Header */}
      <div>
        <Link href="/dashboard/blockchain" className="flex items-center gap-2 text-gray-400 hover:text-white text-sm mb-4 transition-colors">
          <ArrowLeft className="w-4 h-4" /> Back to Explorer
        </Link>
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-orange-500/20 rounded-lg"><Layers className="w-6 h-6 text-orange-400" /></div>
            <div>
              <h1 className="text-2xl font-bold">Rollup Batch Manager</h1>
              <p className="text-gray-400 text-sm">Build merkle trees from threat pool → submit to Hoodi testnet</p>
            </div>
          </div>
          <button
            onClick={() => { setShowForm(true); setError(null); setSuccessInfo(null); }}
            className="flex items-center gap-2 bg-orange-500 hover:bg-orange-600 text-white font-semibold px-4 py-2 rounded-lg transition-colors text-sm"
          >
            <Plus className="w-4 h-4" /> Create Batch
          </button>
        </div>
      </div>

      {/* Step indicator — shown when creating */}
      {currentStep > 0 && (
        <div className="bg-gray-900/60 border border-gray-700/50 rounded-xl p-5">
          <div className="flex items-center justify-between relative">
            <div className="absolute left-0 right-0 top-5 h-0.5 bg-gray-700/50 mx-16 z-0" />
            {STEPS.map((step, i) => {
              const done = currentStep > i + 1;
              const active = currentStep === i + 1;
              return (
                <div key={step} className="flex flex-col items-center gap-2 z-10">
                  <div className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-sm border-2 transition-all ${
                    done ? "bg-green-500 border-green-400 text-white"
                      : active ? "bg-orange-500 border-orange-400 text-white"
                      : "bg-gray-800 border-gray-600 text-gray-400"
                  }`}>
                    {done ? <CheckCircle2 className="w-5 h-5" /> : active ? <Loader2 className="w-5 h-5 animate-spin" /> : i + 1}
                  </div>
                  <span className={`text-xs font-medium text-center max-w-[80px] ${
                    active ? "text-orange-400" : done ? "text-green-400" : "text-gray-500"
                  }`}>{step}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Stats */}
      <div className="grid grid-cols-4 gap-4">
        {[
          { label: "Unbatched Txns",      value: unbatchedCount, color: "text-orange-400" },
          { label: "Live Detections",     value: detectedThreats.filter(t => t.status === "unbatched").length, color: "text-red-400" },
          { label: "Sealed On-chain",     value: sealedCount, color: "text-green-400" },
          { label: "Total Batches",       value: allBatches.length, color: "text-blue-400" },
        ].map(s => (
          <div key={s.label} className="bg-gray-900/60 border border-gray-700/50 rounded-xl p-4 text-center">
            <p className={`text-3xl font-bold font-mono ${s.color}`}>{s.value}</p>
            <p className="text-gray-500 text-xs mt-1">{s.label}</p>
          </div>
        ))}
      </div>

      {/* Error */}
      {error && (
        <div className="bg-red-900/30 border border-red-700/50 rounded-xl p-4 flex items-center gap-3">
          <AlertCircle className="w-5 h-5 text-red-400 shrink-0" />
          <p className="text-red-300 text-sm flex-1">{error}</p>
          <button onClick={() => setError(null)}><X className="w-4 h-4 text-gray-500" /></button>
        </div>
      )}

      {/* Success */}
      {successInfo && (
        <div className="bg-gray-900/80 border border-green-500/40 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-green-400" />
              <span className="font-semibold text-green-400">Batch created successfully!</span>
            </div>
            <button onClick={() => setSuccessInfo(null)}><X className="w-4 h-4 text-gray-500" /></button>
          </div>
          <div>
            <p className="text-xs text-gray-500 mb-1">Batch ID</p>
            <p className="font-mono text-sm text-gray-300">{successInfo.batchId}</p>
          </div>
          <div>
            <p className="text-xs text-gray-500 mb-1">Merkle Root</p>
            <div className="flex items-center gap-2 bg-gray-800/60 rounded-lg p-2">
              <p className="font-mono text-orange-400 text-xs break-all flex-1">{successInfo.merkleRoot}</p>
              <button onClick={() => { navigator.clipboard.writeText(successInfo.merkleRoot); setCopied(true); setTimeout(() => setCopied(false), 2000); }}
                className="shrink-0 p-1 hover:bg-gray-700 rounded">
                {copied ? <Check className="w-3 h-3 text-green-400" /> : <Copy className="w-3 h-3 text-gray-400" />}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Real detected threats pool */}
      {detectedThreats.filter(t => t.status === "unbatched").length > 0 && (
        <div className="bg-gray-900/60 border border-orange-500/30 rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-orange-400 animate-pulse" />
              <h3 className="font-semibold text-orange-400 text-sm">
                Live Threat Pool — {detectedThreats.filter(t => t.status === "unbatched").length} unsubmitted detections
              </h3>
            </div>
            <span className="text-xs text-gray-500">From Deepfake Detector</span>
          </div>
          <div className="space-y-2">
            {detectedThreats.filter(t => t.status === "unbatched").slice(0, 5).map(t => (
              <div key={t.id} className="flex items-center justify-between bg-gray-800/40 rounded-lg px-3 py-2 text-xs">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="px-1.5 py-0.5 bg-purple-500/20 text-purple-300 border border-purple-500/30 rounded text-xs capitalize">{t.mediaType}</span>
                  <span className="text-gray-300 truncate">{t.source}</span>
                  <span className="text-red-400 font-mono shrink-0">score: {t.deepfake_score.toFixed(3)}</span>
                </div>
                <span className="font-mono text-gray-600 shrink-0 ml-3">{t.leafHash.slice(0, 12)}...</span>
              </div>
            ))}
            {detectedThreats.filter(t => t.status === "unbatched").length > 5 && (
              <p className="text-xs text-gray-600 text-center">+{detectedThreats.filter(t => t.status === "unbatched").length - 5} more</p>
            )}
          </div>
          <button
            onClick={() => { setShowForm(true); }}
            className="mt-3 w-full flex items-center justify-center gap-2 bg-orange-500/20 hover:bg-orange-500/30 border border-orange-500/40 text-orange-400 text-sm font-medium py-2 rounded-lg transition-colors"
          >
            <Layers className="w-4 h-4" /> Batch & Submit These to Hoodi
          </button>
        </div>
      )}

      {/* Batch List */}
      <div>
        <h2 className="text-lg font-semibold mb-4">Rollup Batches ({allBatches.length})</h2>
        <div className="space-y-3">
          {submitError && (
            <div className="bg-red-900/30 border border-red-700/50 rounded-xl p-3 flex items-center gap-2 text-red-300 text-sm">
              <AlertCircle className="w-4 h-4 shrink-0" /> {submitError}
            </div>
          )}

          {allBatches.map(batch => {
            const isOnchain = batch.status === "onchain";
            const isPending = !isOnchain;
            const localBatch = localBatches.find(b => b.id === batch.id);
            const isSubmittingThis = submitting === batch.id;

            return (
              <div key={batch.id} className="bg-gray-900/60 border border-gray-700/50 rounded-xl overflow-hidden">
                <Link href={`/dashboard/blockchain/rollup/${encodeURIComponent(batch.id)}`}
                  className="flex items-center justify-between gap-4 p-5 hover:bg-gray-800/20 transition-all group">
                  <div className="flex items-center gap-4 min-w-0">
                    <div className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 ${
                      isOnchain ? "bg-green-900/40 border border-green-700/40" : "bg-orange-900/40 border border-orange-700/40"
                    }`}>
                      {isOnchain ? <CheckCircle2 className="w-6 h-6 text-green-400" /> : <Clock className="w-6 h-6 text-orange-400" />}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-3 mb-1 flex-wrap">
                        <span className="font-semibold text-white font-mono text-sm">{batch.id}</span>
                        <span className={`text-xs px-2 py-0.5 rounded-full font-medium border ${
                          isOnchain
                            ? "border-green-700/50 text-green-400 bg-green-900/30"
                            : "border-orange-700/50 text-orange-400 bg-orange-900/30"
                        }`}>
                          {isOnchain ? "ON-CHAIN · HOODI" : "PENDING"}
                        </span>
                      </div>
                      <p className="text-xs font-mono text-gray-500 truncate">
                        Merkle: {batch.merkleRoot.slice(0, 20)}...{batch.merkleRoot.slice(-8)}
                      </p>
                      <p className="text-xs text-gray-500 mt-0.5">
                        {batch.txCount} txns
                        {batch.blockNumber && <span className="ml-2">· Block #{batch.blockNumber.toLocaleString()}</span>}
                        <span className="ml-2">· {new Date(batch.timestamp).toLocaleString()}</span>
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {isOnchain && batch.txHash && (
                      <a href={`${HOODI_EXPLORER}/tx/${batch.txHash}`} target="_blank" rel="noopener noreferrer"
                        onClick={e => e.stopPropagation()} title="View on Hoodi Etherscan"
                        className="p-1.5 hover:bg-gray-800 rounded transition-colors">
                        <ExternalLink className="w-4 h-4 text-gray-500 hover:text-green-400" />
                      </a>
                    )}
                    <ChevronRight className="w-5 h-5 text-gray-500 group-hover:text-orange-400 transition-colors" />
                  </div>
                </Link>

                {/* Submit button for pending batches */}
                {isPending && localBatch && (
                  <div className="px-5 pb-4 flex items-center justify-between border-t border-gray-800/50 pt-3">
                    <p className="text-xs text-gray-500">
                      Merkle root built — ready to submit to Hoodi testnet
                    </p>
                    <button
                      onClick={() => handleSubmitToHoodi(localBatch)}
                      disabled={isSubmittingThis}
                      className="flex items-center gap-1.5 text-xs px-3 py-1.5 bg-orange-500 hover:bg-orange-600 disabled:opacity-50 text-white rounded-lg transition-colors font-medium"
                    >
                      {isSubmittingThis
                        ? <><Loader2 className="w-3 h-3 animate-spin" /> Submitting...</>
                        : <><ExternalLink className="w-3 h-3" /> Submit to Hoodi</>
                      }
                    </button>
                  </div>
                )}

                {/* TX hash for onchain */}
                {isOnchain && batch.txHash && (
                  <div className="px-5 pb-4 border-t border-gray-800/50 pt-3 flex items-center justify-between">
                    <p className="text-xs font-mono text-gray-600 truncate">TX: {batch.txHash.slice(0, 28)}...{batch.txHash.slice(-6)}</p>
                    <a href={`${HOODI_EXPLORER}/tx/${batch.txHash}`} target="_blank" rel="noopener noreferrer"
                      className="text-xs text-green-400 hover:underline flex items-center gap-1 shrink-0 ml-2">
                      <ExternalLink className="w-3 h-3" /> Etherscan
                    </a>
                  </div>
                )}
              </div>
            );
          })}
          {allBatches.length === 0 && (
            <div className="text-center py-12 text-gray-500">
              <Layers className="w-12 h-12 mx-auto mb-3 opacity-30" />
              <p>No batches yet. Create your first batch!</p>
            </div>
          )}
        </div>
      </div>

      {/* Create Batch Modal */}
      {showForm && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-900 border border-gray-700 rounded-2xl p-6 w-full max-w-md shadow-2xl">
            <div className="flex items-center justify-between mb-6">
              <div className="flex items-center gap-2">
                <Layers className="w-5 h-5 text-orange-400" />
                <h2 className="font-bold text-lg">Create New Batch</h2>
              </div>
              <button onClick={() => setShowForm(false)} className="p-1 hover:bg-gray-800 rounded">
                <X className="w-5 h-5 text-gray-400" />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-sm text-gray-400 mb-1.5">Start Block</label>
                <input
                  type="number"
                  value={startBlock}
                  onChange={e => setStartBlock(Math.max(1, parseInt(e.target.value) || 1))}
                  className="w-full bg-gray-800 border border-gray-600 rounded-lg px-3 py-2.5 text-white focus:outline-none focus:border-orange-500 text-sm"
                  min={1} max={4}
                />
                <p className="text-xs text-gray-600 mt-1">Block range 1-4 (50 txns each)</p>
              </div>

              <div>
                <label className="block text-sm text-gray-400 mb-1.5">End Block</label>
                <input
                  type="number"
                  value={endBlock}
                  onChange={e => setEndBlock(Math.max(startBlock, parseInt(e.target.value) || startBlock))}
                  className="w-full bg-gray-800 border border-gray-600 rounded-lg px-3 py-2.5 text-white focus:outline-none focus:border-orange-500 text-sm"
                  min={startBlock} max={4}
                />
              </div>

              <div>
                <label className="block text-sm text-gray-400 mb-1.5">Batch Size (max transactions)</label>
                <input
                  type="number"
                  value={batchSize}
                  onChange={e => setBatchSize(Math.max(1, Math.min(200, parseInt(e.target.value) || 50)))}
                  className="w-full bg-gray-800 border border-gray-600 rounded-lg px-3 py-2.5 text-white focus:outline-none focus:border-orange-500 text-sm"
                  min={1} max={200}
                />
              </div>

              {/* Preview */}
              <div className="bg-gray-800/60 rounded-lg p-3 border border-gray-700/30 text-xs text-gray-400 space-y-1">
                <p>📦 Will select up to <span className="text-white font-bold">{batchSize}</span> unbatched txns from blocks <span className="text-white font-bold">{startBlock}–{endBlock}</span></p>
                <p>🌳 Merkle root will be computed via SHA-256</p>
                <p>⛓️ Root will be submitted to Hoodi testnet</p>
              </div>

              {error && (
                <div className="bg-red-900/30 border border-red-700/50 rounded-lg p-3 text-red-300 text-sm flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" /> {error}
                </div>
              )}
            </div>

            <div className="flex gap-3 mt-6">
              <button
                onClick={handleCreateBatch}
                disabled={isCreating}
                className="flex-1 flex items-center justify-center gap-2 bg-orange-500 hover:bg-orange-600 disabled:opacity-50 text-white font-semibold py-2.5 rounded-lg transition-colors text-sm"
              >
                {isCreating ? <><Loader2 className="w-4 h-4 animate-spin" /> Processing...</> : "Create Batch"}
              </button>
              <button
                onClick={() => setShowForm(false)}
                className="px-6 py-2.5 bg-gray-800 hover:bg-gray-700 text-gray-300 rounded-lg transition-colors text-sm"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
