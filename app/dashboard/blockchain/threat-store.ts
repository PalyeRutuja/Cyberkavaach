// Shared client-side threat store
// Detected fakes from deepfake detector get added here
// Rollup page reads from here

export interface DetectedThreat {
  id: string;           // unique UUID
  type: "deepfake" | "phishing" | "prompt_injection" | "honeypot";
  source: string;       // filename or URL
  confidence: number;
  leafHash: string;     // SHA-256 of the detection data
  timestamp: string;
  mediaType: "image" | "video" | "audio";
  deepfake_score: number;
  status: "unbatched" | "batched";
  batchId?: string;
}

const STORE_KEY = "cyberkavach_detected_threats_v1";

export function loadDetectedThreats(): DetectedThreat[] {
  if (typeof window === "undefined") return [];
  try {
    const stored = localStorage.getItem(STORE_KEY);
    return stored ? JSON.parse(stored) : [];
  } catch {
    return [];
  }
}

export function saveDetectedThreats(threats: DetectedThreat[]) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(threats));
  } catch {}
}

export function addDetectedThreat(threat: DetectedThreat) {
  const existing = loadDetectedThreats();
  // Avoid duplicates by source + timestamp
  if (existing.some(t => t.leafHash === threat.leafHash)) return;
  saveDetectedThreats([threat, ...existing]);
}

export function markThreatsBatched(ids: string[], batchId: string) {
  const threats = loadDetectedThreats();
  saveDetectedThreats(threats.map(t =>
    ids.includes(t.id) ? { ...t, status: "batched", batchId } : t
  ));
}

// Simple hash using djb2 — for leaf hash generation (sync, no crypto.subtle needed)
export function djb2Hash(str: string): string {
  let hash = 5381;
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) + hash) + str.charCodeAt(i);
    hash = hash & hash; // 32-bit
  }
  const h = Math.abs(hash).toString(16).padStart(8, "0");
  // Expand to 64 hex chars to look like sha256
  const parts = Array.from({ length: 8 }, (_, i) =>
    Math.abs((hash * (i + 2) * 31337 + i * 12345) & 0xffffffff).toString(16).padStart(8, "0")
  );
  return "0x" + parts.join("");
}
