"use client";

import { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  Lock,
  Unlock,
  Eye,
  EyeOff,
  Hash,
  Database,
  Shield,
  CheckCircle,
  XCircle,
  Copy,
  ExternalLink,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

interface ThreatDetail {
  id: string;
  type: string;
  source: string;
  timestamp: string;
  metadata: any;
  decryptedData: any;
  ipfsHash: string;
  leafHash: string;
  merkleRoot: string;
  proof: string[];
}

export default function ThreatDetailPage() {
  const params = useParams();
  const router = useRouter();
  const id = params.id as string;

  const [threat, setThreat] = useState<ThreatDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [showDecrypted, setShowDecrypted] = useState(false);
  const [verificationResult, setVerificationResult] = useState<{
    valid: boolean;
    loading: boolean;
  }>({ valid: false, loading: false });
  const [error, setError] = useState("");

  useEffect(() => {
    fetchThreatDetail();
  }, [id]);

  const fetchThreatDetail = async () => {
    try {
      setLoading(true);
      const response = await fetch(`/api/admin/threats/${id}`);
      if (!response.ok) throw new Error("Failed to fetch threat details");
      const data = await response.json();
      setThreat(data);
      setError("");
    } catch (err) {
      setError("Failed to load threat details");
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const verifyMerkleProof = async () => {
    if (!threat) return;
    setVerificationResult({ valid: false, loading: true });

    try {
      const params = new URLSearchParams({
        action: "verify",
        leafHash: threat.leafHash,
        proof: threat.proof.join(","),
        root: threat.merkleRoot,
      });

      const response = await fetch(`/api/admin/threats/${id}?${params}`);
      const data = await response.json();
      setVerificationResult({ valid: data.valid, loading: false });
    } catch (err) {
      setVerificationResult({ valid: false, loading: false });
      console.error(err);
    }
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="space-y-4 text-center">
          <div className="w-12 h-12 border-4 border-orange-500/30 border-t-orange-500 rounded-full animate-spin mx-auto"></div>
          <p className="text-gray-400">Loading threat details...</p>
        </div>
      </div>
    );
  }

  if (error || !threat) {
    return (
      <div className="space-y-6">
        <Button variant="outline" onClick={() => router.push("/dashboard/admin")}>
          <ArrowLeft className="w-4 h-4 mr-2" />
          Back to Admin
        </Button>
        <div className="text-red-400 text-center py-12">{error || "Threat not found"}</div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Navigation */}
      <div className="flex items-center justify-between">
        <Button variant="outline" onClick={() => router.push("/dashboard/admin")}>
          <ArrowLeft className="w-4 h-4 mr-2" />
          Back to Admin
        </Button>
        <Badge variant="outline" className="bg-indigo-900/30 text-indigo-400 border-indigo-700/50">
          <Shield className="w-3 h-3 mr-1" />
          Admin View
        </Badge>
      </div>

      {/* Threat Header */}
      <Card className="bg-gray-900/60 border-gray-700/50">
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-white text-xl">{threat.id}</CardTitle>
              <div className="flex items-center gap-2 mt-2">
                <Badge variant="outline" className="bg-purple-900/30 text-purple-400 border-purple-700/50">
                  {threat.type}
                </Badge>
                <span className="text-sm text-gray-500">{threat.source}</span>
                <span className="text-sm text-gray-500">
                  {new Date(threat.timestamp).toLocaleString()}
                </span>
              </div>
            </div>
            <Button
              variant="outline"
              onClick={() => setShowDecrypted(!showDecrypted)}
              className="border-indigo-500/50 hover:bg-indigo-950"
            >
              {showDecrypted ? (
                <>
                  <EyeOff className="w-4 h-4 mr-2" />
                  Hide Decrypted
                </>
              ) : (
                <>
                  <Eye className="w-4 h-4 mr-2" />
                  Show Decrypted
                </>
              )}
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Decrypted Data Section */}
          {showDecrypted && threat.decryptedData && (
            <div className="p-4 rounded-lg bg-indigo-900/20 border border-indigo-500/30">
              <div className="flex items-center gap-2 mb-3">
                <Unlock className="w-4 h-4 text-indigo-400" />
                <span className="text-sm font-medium text-indigo-300">Decrypted Content</span>
              </div>
              <pre className="text-sm text-gray-300 overflow-auto max-h-[400px] p-2 bg-gray-950/50 rounded">
                {JSON.stringify(threat.decryptedData, null, 2)}
              </pre>
            </div>
          )}

          {showDecrypted && !threat.decryptedData && (
            <div className="p-4 rounded-lg bg-red-900/20 border border-red-500/30">
              <p className="text-red-400">Unable to decrypt data. Check encryption key.</p>
            </div>
          )}

          {/* IPFS Hash */}
          <div className="p-3 rounded-lg bg-gray-800/50 border border-gray-700/50 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Database className="w-4 h-4 text-blue-400" />
              <span className="text-sm text-gray-400">IPFS Hash:</span>
              <span className="text-sm font-mono text-blue-400 truncate max-w-[300px]">{threat.ipfsHash}</span>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => copyToClipboard(threat.ipfsHash)}
              >
                <Copy className="w-4 h-4" />
              </Button>
              <Link
                href={`https://gateway.pinata.cloud/ipfs/${threat.ipfsHash}`}
                target="_blank"
                className="text-blue-400 hover:text-blue-300"
              >
                <ExternalLink className="w-4 h-4" />
              </Link>
            </div>
          </div>

          {/* Leaf Hash */}
          <div className="p-3 rounded-lg bg-gray-800/50 border border-gray-700/50 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Hash className="w-4 h-4 text-orange-400" />
              <span className="text-sm text-gray-400">Leaf Hash:</span>
              <span className="text-sm font-mono text-orange-400 truncate max-w-[300px]">{threat.leafHash}</span>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => copyToClipboard(threat.leafHash)}
            >
              <Copy className="w-4 h-4" />
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Merkle Verification Section */}
      <Card className="bg-gray-900/60 border-gray-700/50">
        <CardHeader>
          <CardTitle className="text-white flex items-center gap-2">
            <Shield className="w-5 h-5 text-green-400" />
            Merkle Proof Verification
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-3 rounded-lg bg-gray-800/50 border border-gray-700/50">
              <p className="text-xs text-gray-500 mb-1">Merkle Root</p>
              <p className="text-sm font-mono text-orange-400 break-all">{threat.merkleRoot}</p>
            </div>
            <div className="p-3 rounded-lg bg-gray-800/50 border border-gray-700/50">
              <p className="text-xs text-gray-500 mb-1">Proof Path ({threat.proof.length} nodes)</p>
              <div className="space-y-1 max-h-[150px] overflow-auto">
                {threat.proof.map((node, i) => (
                  <p key={i} className="text-xs font-mono text-gray-400">
                    [{i}] {node.slice(0, 20)}...{node.slice(-10)}
                  </p>
                ))}
              </div>
            </div>
          </div>

          <Button
            onClick={verifyMerkleProof}
            disabled={verificationResult.loading}
            className="w-full bg-green-600 hover:bg-green-700"
          >
            {verificationResult.loading ? (
              <>Verifying...</>
            ) : verificationResult.valid ? (
              <>
                <CheckCircle className="w-4 h-4 mr-2" />
                Verified Successfully
              </>
            ) : (
              <>
                <Shield className="w-4 h-4 mr-2" />
                Verify Merkle Proof
              </>
            )}
          </Button>

          {verificationResult.valid && (
            <div className="p-3 rounded-lg bg-green-900/20 border border-green-500/30 flex items-center gap-2">
              <CheckCircle className="w-5 h-5 text-green-400" />
              <span className="text-green-400">
                This threat is cryptographically verified and belongs to the dataset.
              </span>
            </div>
          )}

          {!verificationResult.valid && !verificationResult.loading && (
            <div className="p-3 rounded-lg bg-gray-800/30 border border-gray-700/30">
              <p className="text-sm text-gray-500">
                Click "Verify Merkle Proof" to cryptographically verify this threat
                belongs to the current dataset using the Merkle root.
              </p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
