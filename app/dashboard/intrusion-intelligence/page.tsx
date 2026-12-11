"use client";

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
} from "firebase/firestore";
import {
  AlertTriangle,
  Database,
  ShieldCheck,
  Zap,
  TrendingUp,
  Activity,
  Eye,
  Clock,
  Code2,
  Shield,
  BarChart3,
  Loader2,
} from "lucide-react";
import { PolarAngleAxis, PolarGrid, Radar, RadarChart } from "recharts";

import { db } from "@/app/lib/firebase";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { isDecoySession } from "@/app/lib/decoy-session";
import { submitToBlockchain } from "@/app/lib/blockchain-submission";

type AttackType = "xss" | "sqli";

interface AttackLog {
  id: string;
  attack_type: AttackType;
  source?: string;
  type?: string;
  timestamp?: string;
  message?: string;
  analysis?: {
    verdict?: string;
    confidence?: number;
    detected_by?: string;
  };
  [key: string]: unknown;
}

const chartConfig = {
  total: {
    label: "Total",
    color: "#06b6d4",
  },
} satisfies ChartConfig;

function formatTimestamp(value: unknown): string {
  if (!value) {
    return "N/A";
  }

  if (typeof value === "string") {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toLocaleString();
    }
    return value;
  }

  if (typeof value === "object" && value !== null && "toDate" in value) {
    try {
      const dateObj = (value as { toDate: () => Date }).toDate();
      return dateObj.toLocaleString();
    } catch {
      return "N/A";
    }
  }

  return "N/A";
}

function resolveAttackType(row: Record<string, unknown>): AttackType | null {
  const directType = String(row.attack_type ?? "").toLowerCase();
  if (directType === "xss" || directType === "sqli") {
    return directType;
  }

  const analysis = (row.analysis as Record<string, unknown> | undefined) ?? {};
  const verdict = String(analysis.verdict ?? "").toLowerCase();
  const message = String(row.message ?? "").toLowerCase();
  const combined = `${verdict} ${message}`;

  if (/\bxss\b/.test(combined)) {
    return "xss";
  }

  if (/\bsqli\b|sql\s*injection/.test(combined)) {
    return "sqli";
  }

  return null;
}

export default function IntrusionIntelligencePage() {
  const searchParams = useSearchParams();
  const isDummy = isDecoySession(searchParams);

  const [attackLogs, setAttackLogs] = useState<AttackLog[]>([]);
  const [benignCount, setBenignCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [selectedAttack, setSelectedAttack] = useState<AttackLog | null>(null);
  const [blockchainSubmitting, setBlockchainSubmitting] = useState(false);
  const [blockchainStatus, setBlockchainStatus] = useState<string | null>(null);

  useEffect(() => {
    const attacksQuery = query(
      collection(db, "input_attacks"),
      orderBy("timestamp", "desc"),
      limit(100)
    );

    const unsubscribeAttacks = onSnapshot(
      attacksQuery,
      (snapshot) => {
        const rows = snapshot.docs
          .map((row) => {
            const raw = {
              id: row.id,
              ...(row.data() as Record<string, unknown>),
            } as Record<string, unknown>;
            const resolvedType = resolveAttackType(raw);

            if (!resolvedType) {
              return null;
            }

            return {
              ...raw,
              attack_type: resolvedType,
              source: String(raw.source ?? raw.type ?? "N/A"),
            } as AttackLog;
          })
          .filter((row): row is AttackLog => row !== null);

        setAttackLogs(rows);
        setLoading(false);
      },
      () => {
        setLoading(false);
      }
    );

    const unsubscribeBenign = onSnapshot(doc(db, "intrusion_stats", "benign_counter"), (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.data() as { count?: number };
        setBenignCount(Number(data.count ?? 0));
      } else {
        setBenignCount(0);
      }
    });

    return () => {
      unsubscribeAttacks();
      unsubscribeBenign();
    };
  }, []);

  const totalXss = useMemo(
    () => attackLogs.filter((row) => row.attack_type === "xss").length,
    [attackLogs]
  );

  const totalSqli = useMemo(
    () => attackLogs.filter((row) => row.attack_type === "sqli").length,
    [attackLogs]
  );

  const radarData = useMemo(
    () => [
      { category: "XSS", total: totalXss },
      { category: "SQLi", total: totalSqli },
      { category: "Benign", total: benignCount },
    ],
    [totalXss, totalSqli, benignCount]
  );

  const handleSubmitToBlockchain = async (attack: AttackLog) => {
    setBlockchainSubmitting(true);
    setBlockchainStatus(null);
    try {
      const response = await submitToBlockchain({
        type: "intrusion",
        source: "Intrusion Intelligence",
        data: {
          attack_type: attack.attack_type,
          source: attack.source,
          message: attack.message,
          analysis: attack.analysis,
        },
        timestamp: attack.timestamp || new Date().toISOString(),
        metadata: {
          log_id: attack.id,
          attack_type: attack.attack_type,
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
          <h1 className="text-2xl font-bold text-yellow-200">Intrusion Intelligence</h1>
          <p className="mt-2 text-sm text-yellow-100/80">Can&apos;t fetch currently.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="space-y-2 animate-fade-in">
        <div className="flex items-center gap-3">
          <div className="rounded-full bg-linear-to-br from-red-500 to-orange-500 p-3.5 shadow-lg">
            <Zap className="h-8 w-8 text-white" />
          </div>
          <h1 className="text-4xl font-bold tracking-tight bg-linear-to-r from-red-500 via-orange-500 to-yellow-500 bg-clip-text text-transparent">
            Intrusion Intelligence
          </h1>
        </div>
        <p className="text-muted-foreground ml-11 text-sm px-1">
          Real-time threat detection and analysis for XSS, SQLi, and benign authentication attempts
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-3 animate-fade-in" style={{ animationDelay: "0.1s" }}>
        <Card className="transition-all duration-300 hover:shadow-lg hover:scale-105">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-4">
            <CardTitle className="text-sm font-medium">Total XSS Attacks</CardTitle>
            <div className="rounded-full bg-red-100 dark:bg-red-900/30 p-3 shadow-md">
              <AlertTriangle className="h-6 w-6 text-red-600 dark:text-red-400 animate-pulse" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold text-red-600 dark:text-red-400 tracking-tight">{totalXss}</div>
            <p className="text-xs text-muted-foreground mt-2 flex items-center gap-1">
              <TrendingUp className="h-4 w-4" /> Detected attempts
            </p>
          </CardContent>
        </Card>

        <Card className="transition-all duration-300 hover:shadow-lg hover:scale-105">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-4">
            <CardTitle className="text-sm font-medium">Total SQLi Attacks</CardTitle>
            <div className="rounded-full bg-amber-100 dark:bg-amber-900/30 p-3 shadow-md">
              <Database className="h-6 w-6 text-amber-600 dark:text-amber-400 animate-pulse" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold text-amber-600 dark:text-amber-400 tracking-tight">{totalSqli}</div>
            <p className="text-xs text-muted-foreground mt-2 flex items-center gap-1">
              <TrendingUp className="h-4 w-4" /> Detected attempts
            </p>
          </CardContent>
        </Card>

        <Card className="transition-all duration-300 hover:shadow-lg hover:scale-105">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-4">
            <CardTitle className="text-sm font-medium">Total Benign Attempts</CardTitle>
            <div className="rounded-full bg-emerald-100 dark:bg-emerald-900/30 p-3 shadow-md">
              <ShieldCheck className="h-6 w-6 text-emerald-600 dark:text-emerald-400" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold text-emerald-600 dark:text-emerald-400 tracking-tight">{benignCount}</div>
            <p className="text-xs text-muted-foreground mt-2 flex items-center gap-1">
              <Shield className="h-4 w-4" /> Count only
            </p>
          </CardContent>
        </Card>
      </div>

      <Card className="border-2 border-dashed border-cyan-500/30 animate-fade-in" style={{ animationDelay: "0.2s" }}>
        <CardHeader className="pb-4">
          <div className="flex items-center gap-2">
            <div className="rounded-full bg-cyan-100 dark:bg-cyan-900/30 p-2.5">
              <BarChart3 className="h-6 w-6 text-cyan-600 dark:text-cyan-400" />
            </div>
            <div>
              <CardTitle className="text-lg">Attack Distribution Radar</CardTitle>
              <CardDescription className="mt-1">Visual comparison of XSS, SQLi, and benign attempt totals</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <ChartContainer config={chartConfig} className="mx-auto max-h-130">
            <RadarChart data={radarData} outerRadius="84%" className="text-black dark:text-white">
              <ChartTooltip content={<ChartTooltipContent />} />
              <PolarAngleAxis dataKey="category" />
              <PolarGrid stroke="currentColor" strokeOpacity={0.35} />
              <Radar
                dataKey="total"
                fill="var(--color-total)"
                fillOpacity={0.45}
                stroke="var(--color-total)"
                strokeWidth={3}
              />
            </RadarChart>
          </ChartContainer>
        </CardContent>
      </Card>

      <Card className="border-2 border-dashed border-orange-500/30 animate-fade-in" style={{ animationDelay: "0.3s" }}>
        <CardHeader className="pb-4">
          <div className="flex items-center gap-2">
            <div className="rounded-full bg-orange-100 dark:bg-orange-900/30 p-2.5">
              <Activity className="h-6 w-6 text-orange-600 dark:text-orange-400" />
            </div>
            <div>
              <CardTitle className="text-lg">Attack Activity Log</CardTitle>
              <CardDescription className="mt-1">Click any row to inspect full payload details and metadata</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex items-center justify-center py-8 gap-2 text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin" />
              <span>Loading intrusion logs...</span>
            </div>
          ) : attackLogs.length === 0 ? (
            <div className="flex items-center justify-center py-12">
              <div className="text-center">
                <Shield className="h-16 w-16 text-emerald-500/50 mx-auto mb-2" />
                <p className="text-sm text-muted-foreground">No XSS or SQLi logs detected</p>
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-border/50">
            <Table className="border-collapse">
              <TableHeader className="bg-muted/40">
                <TableRow className="border-b-2 border-border hover:bg-muted/40">
                  <TableHead className="font-semibold text-foreground">Attack Type</TableHead>
                  <TableHead className="font-semibold text-foreground">Source</TableHead>
                  <TableHead className="font-semibold text-foreground">Classification</TableHead>
                  <TableHead className="font-semibold text-foreground">Confidence</TableHead>
                  <TableHead className="font-semibold text-foreground">Timestamp</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {attackLogs.map((log) => (
                  <TableRow
                    key={log.id}
                    className="cursor-pointer transition-all duration-200 hover:bg-muted/60 hover:shadow-sm border-b border-border/50 hover:border-orange-500/50"
                    onClick={() => setSelectedAttack(log)}
                  >
                    <TableCell>
                      <Badge
                        variant={log.attack_type === "xss" ? "destructive" : "secondary"}
                        className="px-3 py-1.5 text-xs font-bold uppercase transition-all duration-200 hover:shadow-md cursor-pointer"
                      >
                        {log.attack_type.toUpperCase()}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-sm font-medium">
                      <span className="px-2 py-1 rounded-full bg-muted text-muted-foreground inline-block">
                        {String(log.source ?? "N/A")}
                      </span>
                    </TableCell>
                    <TableCell className="text-sm font-medium">{String(log.analysis?.verdict ?? "N/A")}</TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <div className="w-12 h-1.5 bg-muted rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${
                              typeof log.analysis?.confidence === "number" && log.analysis.confidence > 0.7
                                ? "bg-red-500"
                                : typeof log.analysis?.confidence === "number" && log.analysis.confidence > 0.4
                                  ? "bg-yellow-500"
                                  : "bg-blue-500"
                            }`}
                            style={{
                              width:
                                typeof log.analysis?.confidence === "number"
                                  ? `${log.analysis.confidence * 100}%`
                                  : "0%",
                            }}
                          />
                        </div>
                        <span className="text-xs font-semibold min-w-14">
                          {typeof log.analysis?.confidence === "number"
                            ? `${(log.analysis.confidence * 100).toFixed(0)}%`
                            : "N/A"}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground flex items-center gap-1.5">
                      <Clock className="h-5 w-5 shrink-0" />
                      {formatTimestamp(log.timestamp)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={Boolean(selectedAttack)} onOpenChange={(open) => !open && setSelectedAttack(null)}>
        <DialogContent className="max-h-[92vh] w-[98vw] max-w-5xl overflow-y-auto overflow-x-hidden bg-linear-to-br from-background via-background to-muted/30 border-2 border-cyan-500/30 shadow-2xl animate-in fade-in zoom-in-95 duration-300">
          <DialogHeader>
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Eye className="h-6 w-6 text-cyan-500" />
                <DialogTitle className="text-xl font-bold">Attack Log Details</DialogTitle>
              </div>
              <DialogDescription className="ml-7">
                Complete record for selected intrusion attempt
              </DialogDescription>
            </div>
          </DialogHeader>

          {selectedAttack ? (
            <div className="space-y-4 pt-2">
              <div className="grid gap-3 md:grid-cols-2">
                <div className="rounded-lg border-2 border-red-500/30 bg-red-50 dark:bg-red-900/10 p-4 transition-all duration-200 hover:border-red-500/50 hover:shadow-md">
                  <p className="text-xs font-semibold text-red-600 dark:text-red-400 mb-2 flex items-center gap-1">
                    <Code2 className="h-5 w-5" /> Attack Type
                  </p>
                  <Badge
                    variant={selectedAttack.attack_type === "xss" ? "destructive" : "secondary"}
                    className="px-3 py-1.5 text-xs font-bold uppercase shadow-md"
                  >
                    {selectedAttack.attack_type}
                  </Badge>
                </div>
                <div className="rounded-lg border-2 border-blue-500/30 bg-blue-50 dark:bg-blue-900/10 p-4 transition-all duration-200 hover:border-blue-500/50 hover:shadow-md">
                  <p className="text-xs font-semibold text-blue-600 dark:text-blue-400 mb-2 flex items-center gap-1">
                    <Activity className="h-5 w-5" /> Source
                  </p>
                  <p className="font-semibold text-foreground">{String(selectedAttack.source ?? "N/A")}</p>
                </div>
                <div className="rounded-lg border-2 border-purple-500/30 bg-purple-50 dark:bg-purple-900/10 p-4 transition-all duration-200 hover:border-purple-500/50 hover:shadow-md">
                  <p className="text-xs font-semibold text-purple-600 dark:text-purple-400 mb-2 flex items-center gap-1">
                    <Clock className="h-5 w-5" /> Timestamp
                  </p>
                  <p className="font-semibold text-foreground text-sm">{formatTimestamp(selectedAttack.timestamp)}</p>
                </div>
                <div className="rounded-lg border-2 border-cyan-500/30 bg-cyan-50 dark:bg-cyan-900/10 p-4 transition-all duration-200 hover:border-cyan-500/50 hover:shadow-md">
                  <p className="text-xs font-semibold text-cyan-600 dark:text-cyan-400 mb-2 flex items-center gap-1">
                    <Code2 className="h-5 w-5" /> Log ID
                  </p>
                  <p className="font-mono text-xs text-foreground break-all">{selectedAttack.id}</p>
                </div>
              </div>

              <div className="rounded-lg border-2 border-green-500/30 bg-green-50 dark:bg-green-900/10 p-4 transition-all duration-200 hover:border-green-500/50 hover:shadow-md">
                <p className="mb-3 text-xs font-semibold text-green-600 dark:text-green-400 flex items-center gap-1">
                  <Activity className="h-5 w-5" /> Raw Payload Data
                </p>
                <pre className="max-h-80 overflow-y-auto overflow-x-hidden whitespace-pre-wrap wrap-break-word rounded-md bg-muted/50 border border-border p-4 text-xs leading-6 font-mono">
                  {JSON.stringify(selectedAttack, null, 2)}
                </pre>
              </div>

              {selectedAttack && (
                <div className="flex flex-col gap-2 pt-2">
                  <Button
                    variant="outline"
                    onClick={() => handleSubmitToBlockchain(selectedAttack)}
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
          ) : null}
        </DialogContent>
      </Dialog>

      <style jsx global>{`
        @keyframes fadeIn {
          from {
            opacity: 0;
            transform: translateY(4px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }

        .animate-fade-in {
          animation: fadeIn 0.5s ease-out forwards;
          opacity: 0;
        }
      `}</style>
    </div>
  );
}
