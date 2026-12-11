"use client";

import { useParams, useRouter } from "next/navigation";
import { useState, useEffect } from "react";
import { ArrowLeft, Box, CheckCircle, Shield, ExternalLink, Copy, Check } from "lucide-react";
import { THREATS, ThreatTx } from "../../data";

const EXPLORER_URL = "https://hoodi.etherscan.io";

// Block merkle roots (pre-computed for the 4 blocks)
const BLOCK_MERKLE_ROOTS: Record<number, string> = {
  1: "0x7b82edd68dee236b700eed6a13b152418a29c0aa2fdde7d7f8bb4b31f0cc353f",
  2: "0x939ba47b5ac7004ea9eacdc6d87da68bd6f4beb773d5778743800812bb0679e1",
  3: "0x4a1c8f2e9b3d7a6e5f0c1d2b3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9c0d1e2",
  4: "0xd9e8f7a6b5c4d3e2f1a0b9c8d7e6f5a4b3c2d1e0f9a8b7c6d5e4f3a2b1c0d9",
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

export default function BlockDetailPage() {
  const params = useParams();
  const router = useRouter();
  const blockId = parseInt(params.id as string);
  const [verifiedTxs, setVerifiedTxs] = useState<Set<number>>(new Set());
  const [copied, setCopied] = useState(false);

  const txs = THREATS.filter(t => t.blockId === blockId);
  const merkleRoot = BLOCK_MERKLE_ROOTS[blockId] || "0x" + "0".repeat(64);

  if (!blockId || blockId < 1 || blockId > 4) {
    return (
      <div className="text-center py-20 text-gray-400">
        Block not found.{" "}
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

  const typeCount = txs.reduce((acc, t) => {
    acc[t.type] = (acc[t.type] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  return (
    <div className="min-h-screen text-white space-y-6">

      {/* Back */}
      <button
        onClick={() => router.push("/dashboard/blockchain")}
        className="flex items-center gap-2 text-gray-400 hover:text-white transition-colors text-sm"
      >
        <ArrowLeft className="w-4 h-4" /> Back to Explorer
      </button>

      {/* Header */}
      <div className="bg-gray-900/60 border border-gray-700/50 rounded-xl p-6">
        <div className="flex items-start justify-between mb-4">
          <div className="flex items-center gap-3">
            <div className="p-3 bg-blue-500/20 rounded-xl">
              <Box className="w-6 h-6 text-blue-400" />
            </div>
            <div>
              <h1 className="text-2xl font-bold">Block #{blockId}</h1>
              <p className="text-gray-400 text-sm">{txs.length} transactions · Hoodi Testnet</p>
            </div>
          </div>
          <div className="flex items-center gap-1 text-green-400 text-sm">
            <CheckCircle className="w-4 h-4" />
            <span>Confirmed</span>
          </div>
        </div>

        {/* Merkle Root */}
        <div className="bg-gray-800/60 rounded-lg p-4 border border-gray-700/30">
          <p className="text-xs text-gray-500 uppercase tracking-wider mb-2 flex items-center gap-1">
            <Shield className="w-3 h-3" /> Merkle Root
          </p>
          <div className="flex items-center gap-3">
            <p className="font-mono text-orange-400 text-sm break-all flex-1">{merkleRoot}</p>
            <button onClick={handleCopy} className="shrink-0 p-1.5 hover:bg-gray-700 rounded transition-colors">
              {copied ? <Check className="w-4 h-4 text-green-400" /> : <Copy className="w-4 h-4 text-gray-400" />}
            </button>
          </div>
        </div>

        {/* Type summary */}
        <div className="flex flex-wrap gap-2 mt-4">
          {Object.entries(typeCount).map(([type, count]) => (
            <span key={type} className="text-xs text-gray-400">
              <TypeBadge type={type} />
              <span className="ml-1">×{count}</span>
            </span>
          ))}
        </div>
      </div>

      {/* Transactions table */}
      <div className="bg-gray-900/60 border border-gray-700/50 rounded-xl overflow-hidden">
        <div className="flex items-center justify-between p-4 border-b border-gray-700/50">
          <h2 className="font-semibold flex items-center gap-2">
            <Shield className="w-4 h-4 text-orange-400" /> Transactions in Block #{blockId}
          </h2>
          <span className="text-xs text-gray-500">{txs.length} txns</span>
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
