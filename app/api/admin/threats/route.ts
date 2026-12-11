import { NextResponse } from "next/server";
import { encryptData } from "@/app/lib/crypto-utils";
import { uploadToIPFS } from "@/app/lib/ipfs-utils";
import { hashLeaf, buildMerkleRoot } from "@/app/lib/merkle-utils";
import { loadThreats, addThreat } from "@/app/lib/threats-store";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { type, source, data, timestamp, metadata } = body;

    if (!type || !source || !data) {
      return NextResponse.json(
        { error: "Missing required fields: type, source, data" },
        { status: 400 }
      );
    }

    // Encrypt the sensitive data
    const { encrypted, iv } = encryptData(JSON.stringify(data));

    // Create threat record
    const threatRecord = {
      id: `THREAT-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`,
      type,
      source,
      timestamp: timestamp || new Date().toISOString(),
      encrypted,
      iv,
      metadata: metadata || {},
      createdAt: new Date().toISOString(),
    };

    // Upload to IPFS
    const ipfsHash = await uploadToIPFS(threatRecord);
    threatRecord.ipfsHash = ipfsHash;

    // Calculate leaf hash for Merkle tree
    threatRecord.leafHash = hashLeaf(JSON.stringify(threatRecord));

    // Persist to disk
    await addThreat(threatRecord);

    // Recalculate Merkle root
    const threats = await loadThreats();
    const leaves = threats.map((t) => t.leafHash);
    const merkleRoot = buildMerkleRoot(leaves);

    return NextResponse.json({
      success: true,
      threatId: threatRecord.id,
      ipfsHash,
      leafHash: threatRecord.leafHash,
      merkleRoot,
      totalThreats: threats.length,
    });
  } catch (error) {
    console.error("Admin store error:", error);
    return NextResponse.json(
      { error: "Failed to store threat", details: (error as Error).message },
      { status: 500 }
    );
  }
}

export async function GET() {
  try {
    const threats = await loadThreats();
    return NextResponse.json({
      threats: threats.map((t) => ({
        id: t.id,
        type: t.type,
        source: t.source,
        timestamp: t.timestamp,
        ipfsHash: t.ipfsHash,
        leafHash: t.leafHash,
        metadata: t.metadata,
        createdAt: t.createdAt,
      })),
      total: threats.length,
      merkleRoot:
        threats.length > 0
          ? buildMerkleRoot(threats.map((t) => t.leafHash))
          : "",
    });
  } catch (error) {
    console.error("Admin fetch error:", error);
    return NextResponse.json(
      { error: "Failed to fetch threats", details: (error as Error).message },
      { status: 500 }
    );
  }
}
