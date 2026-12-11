"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ShieldCheck,
  Lock,
  Eye,
  Hash,
  Database,
  Server,
  ChevronRight,
  RefreshCw,
  AlertTriangle,
  FileText,
  Image,
  Video,
  MessageSquare,
  Link as LinkIcon,
  CheckCircle,
} from "lucide-react";
import { isDecoySession } from "@/app/lib/decoy-session";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

interface Threat {
  id: string;
  type: string;
  source: string;
  timestamp: string;
  ipfsHash: string;
  leafHash: string;
  metadata: any;
  createdAt: string;
}

const TYPE_ICONS: Record<string, any> = {
  deepfake: Video,
  phishing: MessageSquare,
  url: LinkIcon,
  prompt_injection: AlertTriangle,
  image: Image,
  text: FileText,
};

const TYPE_COLORS: Record<string, string> = {
  deepfake: "bg-purple-900/60 text-purple-300 border-purple-700/50",
  phishing: "bg-red-900/60 text-red-300 border-red-700/50",
  url: "bg-orange-900/60 text-orange-300 border-orange-700/50",
  prompt_injection: "bg-yellow-900/60 text-yellow-300 border-yellow-700/50",
  image: "bg-blue-900/60 text-blue-300 border-blue-700/50",
  text: "bg-green-900/60 text-green-300 border-green-700/50",
};

function truncateHash(hash: string, chars = 12) {
  if (!hash) return "";
  return hash.slice(0, chars) + "..." + hash.slice(-6);
}

export default function AdminPage() {
  const searchParams = useSearchParams();
  const isDummy = isDecoySession(searchParams);

  const [threats, setThreats] = useState<Threat[]>([]);
  const [merkleRoot, setMerkleRoot] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const fetchThreats = async () => {
    try {
      setRefreshing(true);
      const response = await fetch("/api/admin/threats");
      if (!response.ok) throw new Error("Failed to fetch threats");
      const data = await response.json();
      setThreats(data.threats || []);
      setMerkleRoot(data.merkleRoot || "");
      setError("");
    } catch (err) {
      setError("Failed to load threats data");
      console.error(err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchThreats();
  }, []);

  if (isDummy) {
    return (
      <div className="space-y-6">
        <div className="rounded-xl border border-yellow-500/30 bg-yellow-500/10 p-6">
          <h1 className="text-2xl font-bold text-yellow-200">Admin Panel</h1>
          <p className="mt-2 text-sm text-yellow-100/80">Admin features are disabled in decoy mode.</p>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="space-y-4 text-center">
          <div className="w-12 h-12 border-4 border-orange-500/30 border-t-orange-500 rounded-full animate-spin mx-auto"></div>
          <p className="text-gray-400">Loading admin panel...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <div className="flex items-center gap-3 mb-1">
            <ShieldCheck className="text-indigo-400 w-7 h-7" />
            <h1 className="text-2xl font-bold text-white">Admin Panel</h1>
          </div>
          <p className="text-gray-400 text-sm">Manage encrypted threats and verify Merkle proofs</p>
        </div>
        <Button
          variant="outline"
          onClick={fetchThreats}
          disabled={refreshing}
          className="border-gray-700 hover:border-indigo-500/50"
        >
          <RefreshCw className={`w-4 h-4 mr-2 ${refreshing ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="bg-gray-900/60 border-gray-700/50">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium text-gray-400 flex items-center gap-2">
              <Database className="w-4 h-4 text-indigo-400" />
              Total Threats
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-3xl font-bold text-white">{threats.length}</p>
          </CardContent>
        </Card>

        <Card className="bg-gray-900/60 border-gray-700/50">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium text-gray-400 flex items-center gap-2">
              <Lock className="w-4 h-4 text-green-400" />
              Encrypted
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-3xl font-bold text-white">{threats.length}</p>
            <p className="text-xs text-gray-500 mt-1">AES-256-CBC</p>
          </CardContent>
        </Card>

        <Card className="bg-gray-900/60 border-gray-700/50">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium text-gray-400 flex items-center gap-2">
              <Hash className="w-4 h-4 text-orange-400" />
              Merkle Root
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm font-mono text-white truncate" title={merkleRoot}>
              {truncateHash(merkleRoot, 16)}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Threats List */}
      <Card className="bg-gray-900/60 border-gray-700/50">
        <CardHeader>
          <CardTitle className="text-white flex items-center gap-2">
            <Eye className="w-5 h-5 text-indigo-400" />
            Detected Threats
          </CardTitle>
        </CardHeader>
        <CardContent>
          {/* Blockchain Actions */}
          {merkleRoot && (
            <div className="flex items-center gap-3 p-4 rounded-lg bg-orange-900/20 border border-orange-500/30"
            >
              <Database className="w-5 h-5 text-orange-400" />
              <div className="flex-1">
                <p className="text-sm text-orange-300">Store Merkle Root on Blockchain</p>
                <p className="text-xs text-gray-500">Save the current root to the smart contract</p>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={async () => {
                  try {
                    const response = await fetch("/api/admin/merkle", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ merkleRoot }),
                    });
                    const data = await response.json();
                    if (data.success) {
                      alert(`Merkle root stored! TX: ${data.transactionHash.slice(0, 20)}...`);
                    } else {
                      alert(`Error: ${data.error}`);
                    }
                  } catch (err) {
                    alert("Failed to store on blockchain");
                  }
                }}
                className="border-orange-500/50 text-orange-400 hover:bg-orange-950"
              >
                Store on Chain
              </Button>
            </div>
          )}

          {error ? (
            <div className="text-red-400 text-center py-8">{error}</div>
          ) : threats.length === 0 ? (
            <div className="text-center py-12 text-gray-500">
              <Database className="w-12 h-12 mx-auto mb-4 opacity-50" />
              <p>No threats detected yet</p>
              <p className="text-sm mt-2">Use detection tools to populate this list</p>
            </div>
          ) : (
            <div className="space-y-3">
              {threats.map((threat) => {
                const Icon = TYPE_ICONS[threat.type] || FileText;
                return (
                  <Link
                    key={threat.id}
                    href={`/dashboard/admin/${threat.id}`}
                    className="flex items-center gap-4 p-4 rounded-lg bg-gray-800/50 border border-gray-700/50 hover:border-indigo-500/50 hover:bg-gray-800/80 transition-all group"
                  >
                    <div className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${TYPE_COLORS[threat.type]?.split(" ")[0] || "bg-gray-800"}`}>
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-sm font-medium text-white truncate">
                          {threat.id}
                        </span>
                        <Badge variant="outline" className={TYPE_COLORS[threat.type] || "bg-gray-800 text-gray-300"}>
                          {threat.type}
                        </Badge>
                        <Badge variant="outline" className="bg-green-900/30 text-green-400 border-green-700/50">
                          <Lock className="w-3 h-3 mr-1" />
                          Encrypted
                        </Badge>
                      </div>
                      <div className="flex items-center gap-4 text-xs text-gray-500">
                        <span>{threat.source}</span>
                        <span>{new Date(threat.timestamp).toLocaleString()}</span>
                        <span className="font-mono truncate max-w-[200px]" title={threat.ipfsHash}>
                          IPFS: {truncateHash(threat.ipfsHash, 8)}
                        </span>
                      </div>
                    </div>
                    <ChevronRight className="w-5 h-5 text-gray-600 group-hover:text-indigo-400 transition-colors shrink-0" />
                  </Link>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Merkle Verification Section */}
      <Card className="bg-gray-900/60 border-gray-700/50">
        <CardHeader>
          <CardTitle className="text-white flex items-center gap-2">
            <CheckCircle className="w-5 h-5 text-green-400" />
            Merkle Verification
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="text-sm text-gray-400 space-y-2">
            <p>Verify that a threat belongs to the dataset using Merkle proofs:</p>
            <ol className="list-decimal list-inside space-y-1 ml-2">
              <li>Fetch the root from the smart contract</li>
              <li>Take the leaf being verified</li>
              <li>Use the Merkle proof</li>
              <li>Recompute the path and compare</li>
            </ol>
          </div>
          <div className="p-4 rounded-lg bg-gray-800/50 border border-gray-700/50">
            <p className="text-xs text-gray-500 mb-2">Current Merkle Root:</p>
            <p className="text-sm font-mono text-orange-400 break-all">{merkleRoot || "No threats stored yet"}</p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
