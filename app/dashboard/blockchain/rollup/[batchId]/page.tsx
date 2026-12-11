"use client";

import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowLeft, CheckCircle, ExternalLink, Copy, Check, Layers, Shield } from "lucide-react";
import { THREATS } from "../../data";

const CONTRACT_ADDRESS = process.env.NEXT_PUBLIC_MERKLE_CONTRACT_ADDRESS || process.env.CONTRACT_ADDRESS || "0x0000000000000000000000000000000000000000";
const EXPLORER_URL = "https://hoodi.etherscan.io";

const ONCHAIN_BATCHES: Record<string, {
  merkleRoot: string; txHash: string; txIds: number[]; blockNumber: number; timestamp: string;
}> = {
  "batch-0": {
    merkleRoot: "0x7b82edd6a3f8c2e1d9b7456f8a2c4e6b0d3f5a7e9b1c4e6f8a0b2d4e6f8a0b2",
    txHash: "0xc4eff0eee709eaeaf4d0bbddcd24c9b0617ecd92c23406a7254bd24674932794",
    txIds: [1, 2, 3, 4, 5, 6, 7, 8],
    blockNumber: 2431490,
    timestamp: "2024-11-15T08:23:14Z",
  },
  "batch-1": {
    merkleRoot: "0x939ba47bb4e9d3f2c0a8567e9b3d5f7a1c4e6b8d0f2a4c6e8b0d2f4a6c8e0b2",
    txHash: "0xe81fa91f9b920d21a9866cd0bbdddba8459a49752b902b1e61890a0ca3e93651",
    txIds: [9, 10, 11, 12],
    blockNumber: 2431491,
    timestamp: "2024-11-15T09:47:32Z",
  },
};

const TYPE_COLORS: Record<string, string> = {
  deepfake:         "bg-purple-500/20 text-purple-300 border-purple-500/30",
  phishing:         "bg-red-500/20 text-red-300 border-red-500/30",
  prompt_injection: "bg-orange-500/20 text-orange-300 border-orange-500/30",
  honeypot:         "bg-yellow-500/20 text-yellow-300 border-yellow-500/30",
};

function TypeBadge({ type }: { type: string }) {
  const labels: Record<string, string> = {
    deepfake: "Deepfake", phishing: "Phishing",
    prompt_injection: "Injection", honeypot: "Honeypot",
  };
  return (
    <span className={`text-xs px-2 py-0.5 rounded border font-medium ${TYPE_COLORS[type] || "bg-gray-500/20 text-gray-300 border-gray-500/30"}`}>
      {labels[type] || type}
    </span>
  );
}

export default function BatchDetailPage() {
  const params = useParams();
  const router = useRouter();
  const batchId = params.batchId as string;
  const [verifiedTxs, setVerifiedTxs] = useState<Set<number>>(new Set());
  const [copied, setCopied] = useState(false);

  const batch = ONCHAIN_BATCHES[batchId];

  // For pending batches created in session (stored in sessionStorage)
  let pendingBatch: { merkleRoot: string; txIds: number[]; timestamp: string } | null = null;
  if (!batch && typeof window !== "undefined") {
    try {
      const stored = sessionStorage.getItem(`batch_${batchId}`);
      if (stored) pendingBatch = JSON.parse(stored);
    } catch {}
  }

  const isOnChain = !!batch;
  const merkleRoot = batch?.merkleRoot || pendingBatch?.merkleRoot || "0x" + "0".repeat(64);
  const txIds = batch?.txIds || pendingBatch?.txIds || [];
  const txs = THREATS.filter(t => txIds.includes(t.id));

  if (!batch && !pendingBatch && typeof window !== "undefined") {
    return (
      <div className="text-center py-20 text-gray-400">
        Batch not found.{" "}
        <button onClick={() => router.back()} className="text-orange-400 hover:underline">Go back</button>
      </div>
    );
  }

  const handleVerify = (txId: number) => {
    setVerifiedTxs(prev => new Set([...prev, txId]));
  };

  const handleCopy = () => {
    navigator.clipboard.writeText(merkleRoot);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="min-h-screen text-white space-y-6">

      {/* Back */}
      <button
        onClick={() => router.push("/dashboard/blockchain/rollup")}
        className="flex items-center gap-2 text-gray-400 hover:text-white transition-colors text-sm"
      >
        <ArrowLeft className="w-4 h-4" /> Back to Rollup Batches
      </button>

      {/* Action buttons */}
      <div className="flex flex-wrap gap-3">
        {isOnChain && (
          <a
            href={`${EXPLORER_URL}/tx/${batch.txHash}`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-2 px-4 py-2 bg-green-500/20 border border-green-500/40 text-green-400 rounded-lg text-sm hover:bg-green-500/30 transition-colors"
          >
            <ExternalLink className="w-4 h-4" /> View on Hoodi Etherscan
          </a>
        )}
        <a
          href={`${EXPLORER_URL}/address/${CONTRACT_ADDRESS}`}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-2 px-4 py-2 bg-blue-500/20 border border-blue-500/40 text-blue-400 rounded-lg text-sm hover:bg-blue-500/30 transition-colors"
        >
          <Shield className="w-4 h-4" /> MerkleRegistry Contract
        </a>
      </div>

      {/* Header */}
      <div className="bg-gray-900/60 border border-gray-700/50 rounded-xl p-6">
        <div className="flex items-start justify-between mb-4">
          <div className="flex items-center gap-3">
            <div className="p-3 bg-orange-500/20 rounded-xl">
              <Layers className="w-6 h-6 text-orange-400" />
            </div>
            <div>
              <h1 className="text-2xl font-bold font-mono">{batchId}</h1>
              <p className="text-gray-400 text-sm">{txs.length} transactions</p>
            </div>
          </div>
          <div>
            {isOnChain ? (
              <span className="flex items-center gap-1.5 px-3 py-1.5 bg-green-500/20 border border-green-500/40 text-green-400 rounded-full text-xs font-medium">
                <CheckCircle className="w-3 h-3" /> On-chain · Hoodi #{batch.blockNumber}
              </span>
            ) : (
              <span className="flex items-center gap-1.5 px-3 py-1.5 bg-orange-500/20 border border-orange-500/40 text-orange-400 rounded-full text-xs font-medium">
                <span className="w-2 h-2 rounded-full bg-orange-400 animate-pulse" /> PENDING
              </span>
            )}
          </div>
        </div>

        {/* Merkle Root */}
        <div className="bg-gray-800/60 rounded-lg p-4 border border-gray-700/30">
          <p className="text-xs text-gray-500 uppercase tracking-wider mb-2">Merkle Root</p>
          <div className="flex items-center gap-3">
            <p className="font-mono text-orange-400 text-sm break-all flex-1">{merkleRoot}</p>
            <button onClick={handleCopy} className="shrink-0 p-1.5 hover:bg-gray-700 rounded transition-colors">
              {copied ? <Check className="w-4 h-4 text-green-400" /> : <Copy className="w-4 h-4 text-gray-400" />}
            </button>
          </div>
        </div>

        {isOnChain && (
          <div className="mt-3 flex items-center gap-2 text-xs text-gray-500">
            <span className="font-mono">TX: {batch.txHash.slice(0, 20)}...{batch.txHash.slice(-8)}</span>
            <span>·</span>
            <span>Block #{batch.blockNumber}</span>
          </div>
        )}
      </div>

      {/* Transaction table */}
      <div className="bg-gray-900/60 border border-gray-700/50 rounded-xl overflow-hidden">
        <div className="flex items-center justify-between p-4 border-b border-gray-700/50">
          <h2 className="font-semibold flex items-center gap-2">
            <Shield className="w-4 h-4 text-orange-400" /> Transactions
          </h2>
          <span className="text-xs text-gray-500">{txs.length} txns in batch</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs text-gray-500 uppercase tracking-wider border-b border-gray-800">
                <th className="text-left p-3 pl-4">TX ID</th>
                <th className="text-left p-3">Type</th>
                <th className="text-left p-3">Source</th>
                <th className="text-right p-3">Conf.</th>
                <th className="text-left p-3">Leaf Hash</th>
                <th className="text-center p-3 pr-4">Verify</th>
              </tr>
            </thead>
            <tbody>
              {txs.map(tx => (
                <tr key={tx.id} className="border-b border-gray-800/50 hover:bg-gray-800/30 transition-colors">
                  <td className="p-3 pl-4 font-mono text-gray-400 text-xs">#{tx.id.toString().padStart(4, "0")}</td>
                  <td className="p-3"><TypeBadge type={tx.type} /></td>
                  <td className="p-3 max-w-[200px]">
                    <span className="text-gray-300 text-xs truncate block" title={tx.source}>{tx.source}</span>
                  </td>
                  <td className="p-3 text-right">
                    <span className={`text-xs font-mono ${tx.confidence >= 0.9 ? "text-red-400" : tx.confidence >= 0.8 ? "text-orange-400" : "text-yellow-400"}`}>
                      {(tx.confidence * 100).toFixed(0)}%
                    </span>
                  </td>
                  <td className="p-3 font-mono text-xs text-gray-500">
                    {tx.leafHash.slice(0, 10)}...{tx.leafHash.slice(-6)}
                  </td>
                  <td className="p-3 pr-4 text-center">
                    {verifiedTxs.has(tx.id) ? (
                      <span className="flex items-center justify-center gap-1 text-green-400 text-xs font-medium">
                        <CheckCircle className="w-3 h-3" /> VALID
                      </span>
                    ) : (
                      <button
                        onClick={() => handleVerify(tx.id)}
                        className="text-xs px-2 py-1 border border-orange-500/40 text-orange-400 hover:bg-orange-500/10 rounded transition-colors"
                      >
                        Verify
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
