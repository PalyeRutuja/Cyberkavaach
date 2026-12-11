"use client";

export const dynamic = 'force-dynamic';

import { useState, useEffect } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Blocks, ArrowRight, Shield, Clock, Hash, Activity, Layers } from "lucide-react";
import { isDecoySession } from "@/app/lib/decoy-session";

const TYPE_BADGE: Record<string, string> = {
  deepfake: "bg-purple-900/60 text-purple-300 border border-purple-700/50",
  phishing: "bg-red-900/60 text-red-300 border border-red-700/50",
  prompt_injection: "bg-orange-900/60 text-orange-300 border border-orange-700/50",
  honeypot: "bg-yellow-900/60 text-yellow-300 border border-yellow-700/50",
  url: "bg-blue-900/60 text-blue-300 border border-blue-700/50",
  intrusion: "bg-pink-900/60 text-pink-300 border border-pink-700/50",
  text: "bg-green-900/60 text-green-300 border border-green-700/50",
};

function truncate(hash: string, chars = 16) {
  if (!hash) return "";
  return hash.slice(0, chars + 2) + "..." + hash.slice(-6);
}

function formatTime(iso: string) {
  const d = new Date(iso);
  return d.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
}

interface Threat {
  id: string;
  type: string;
  source: string;
  timestamp: string;
  ipfsHash: string;
  leafHash: string;
  metadata: any;
}

export default function BlockchainExplorerPage() {
  const searchParams = useSearchParams();
  const isDummy = isDecoySession(searchParams);
  const [threats, setThreats] = useState<Threat[]>([]);
  const [loading, setLoading] = useState(true);
  const [merkleRoot, setMerkleRoot] = useState("");

  useEffect(() => {
    async function fetchThreats() {
      try {
        const response = await fetch("/api/admin/threats");
        if (response.ok) {
          const data = await response.json();
          setThreats(data.threats || []);
          setMerkleRoot(data.merkleRoot || "");
        }
      } catch (error) {
        console.error("Failed to fetch threats:", error);
      } finally {
        setLoading(false);
      }
    }
    fetchThreats();
  }, []);

  if (isDummy) {
    return (
      <div className="space-y-6">
        <div className="rounded-xl border border-yellow-500/30 bg-yellow-500/10 p-6">
          <h1 className="text-2xl font-bold text-yellow-200">Blockchain Threat Ledger</h1>
          <p className="mt-2 text-sm text-yellow-100/80">Can't fetch currently.</p>
        </div>
      </div>
    );
  }

  const unbatchedCount = threats.length;
  const totalCount = threats.length;

  return (
    <div className="min-h-screen bg-[#0a0f1e] text-gray-100 p-6">
      {/* Header */}
      <div className="flex items-center justify-between mb-8">
        <div>
          <div className="flex items-center gap-3 mb-1">
            <Blocks className="text-orange-400 w-7 h-7" />
            <h1 className="text-2xl font-bold text-white">CyberKavach Explorer</h1>
          </div>
          <p className="text-gray-400 text-sm">On-chain threat intelligence • Hoodi Testnet</p>
        </div>
        <Link
          href="/dashboard/blockchain/rollup"
          className="flex items-center gap-2 bg-orange-500 hover:bg-orange-600 text-white font-semibold px-5 py-2.5 rounded-lg transition-colors"
        >
          <Layers className="w-4 h-4" />
          Rollup Batches
          <ArrowRight className="w-4 h-4" />
        </Link>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
        {[
          { label: "Total Txns", value: String(totalCount), icon: <Activity className="w-5 h-5 text-orange-400" /> },
          { label: "Sealed", value: "0", icon: <Shield className="w-5 h-5 text-green-400" /> },
          { label: "Pending", value: String(unbatchedCount), icon: <Clock className="w-5 h-5 text-yellow-400" /> },
          { label: "Merkle Root", value: merkleRoot ? truncate(merkleRoot, 4) : "—", icon: <Hash className="w-5 h-5 text-blue-400" /> },
        ].map((stat) => (
          <div key={stat.label} className="bg-gray-900/60 border border-gray-700/50 rounded-xl p-4 flex items-center gap-3">
            {stat.icon}
            <div>
              <div className="text-2xl font-bold text-white">{stat.value}</div>
              <div className="text-xs text-gray-400">{stat.label}</div>
            </div>
          </div>
        ))}
      </div>

      <div className="grid md:grid-cols-2 gap-6">
        {/* Merkle Root Info */}
        <div className="bg-gray-900/60 border border-gray-700/50 rounded-xl overflow-hidden">
          <div className="flex items-center gap-2 px-5 py-4 border-b border-gray-700/50">
            <Hash className="w-5 h-5 text-orange-400" />
            <h2 className="font-semibold text-white">Current Merkle Root</h2>
          </div>
          <div className="p-5">
            {merkleRoot ? (
              <>
                <p className="text-sm font-mono text-orange-400 break-all mb-3">{merkleRoot}</p>
                <p className="text-xs text-gray-500">
                  This root represents {threats.length} threat(s) in the current dataset.
                  Admin can store this on-chain via the Admin Panel.
                </p>
              </>
            ) : (
              <p className="text-sm text-gray-500">No threats stored yet. Use detection tools to populate.</p>
            )}
          </div>
        </div>

        {/* Latest Transactions */}
        <div className="bg-gray-900/60 border border-gray-700/50 rounded-xl overflow-hidden">
          <div className="flex items-center gap-2 px-5 py-4 border-b border-gray-700/50">
            <Hash className="w-5 h-5 text-orange-400" />
            <h2 className="font-semibold text-white">Latest Transactions</h2>
            {unbatchedCount > 0 && (
              <span className="ml-2 text-xs text-yellow-400 bg-yellow-900/30 px-2 py-0.5 rounded-full">
                {unbatchedCount} unbatched
              </span>
            )}
          </div>
          <div className="divide-y divide-gray-700/30 max-h-[500px] overflow-auto">
            {loading ? (
              <div className="px-5 py-8 text-center text-gray-400">
                <Clock className="w-6 h-6 animate-spin mx-auto mb-2" />
                Loading transactions...
              </div>
            ) : threats.length === 0 ? (
              <div className="px-5 py-8 text-center text-gray-500">
                <p>No transactions yet</p>
                <p className="text-xs mt-2">Use detection tools to submit threats</p>
              </div>
            ) : (
              threats.map((threat) => (
                <Link
                  key={threat.id}
                  href={`/dashboard/admin/${threat.id}`}
                  className="block px-5 py-3 hover:bg-gray-800/30 transition-colors"
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-xs text-gray-400 font-mono">{threat.id}</span>
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${TYPE_BADGE[threat.type] || 'bg-gray-800 text-gray-300'}`}>
                      {threat.type}
                    </span>
                    <span className="text-xs px-2 py-0.5 rounded-full font-medium border border-orange-700/50 text-orange-400 bg-orange-900/30">
                      UNBATCHED
                    </span>
                  </div>
                  <div className="text-xs text-gray-500 truncate">{threat.source}</div>
                  <div className="text-xs text-gray-600 font-mono truncate mt-0.5">{truncate(threat.leafHash, 18)}</div>
                </Link>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
