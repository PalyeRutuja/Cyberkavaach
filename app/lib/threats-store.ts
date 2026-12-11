import { promises as fs } from "fs";
import path from "path";

const DATA_FILE = path.join(process.cwd(), "threats-data.json");

interface ThreatRecord {
  id: string;
  type: string;
  source: string;
  timestamp: string;
  encrypted: string;
  iv: string;
  metadata: any;
  ipfsHash: string;
  leafHash: string;
  createdAt: string;
}

interface ThreatsData {
  threats: ThreatRecord[];
  lastUpdated: string;
}

export async function loadThreats(): Promise<ThreatRecord[]> {
  try {
    const data = await fs.readFile(DATA_FILE, "utf-8");
    const parsed: ThreatsData = JSON.parse(data);
    return parsed.threats || [];
  } catch {
    return [];
  }
}

export async function saveThreats(threats: ThreatRecord[]): Promise<void> {
  const data: ThreatsData = {
    threats,
    lastUpdated: new Date().toISOString(),
  };
  await fs.writeFile(DATA_FILE, JSON.stringify(data, null, 2));
}

export async function addThreat(threat: ThreatRecord): Promise<void> {
  const threats = await loadThreats();
  threats.push(threat);
  await saveThreats(threats);
}

export async function getThreatById(id: string): Promise<ThreatRecord | null> {
  const threats = await loadThreats();
  return threats.find((t) => t.id === id) || null;
}
