import { NextResponse } from "next/server";
import { decryptData } from "@/app/lib/crypto-utils";
import { fetchFromIPFS } from "@/app/lib/ipfs-utils";
import { verifyMerkleProof, buildMerkleRoot } from "@/app/lib/merkle-utils";
import { loadThreats, getThreatById } from "@/app/lib/threats-store";

export async function GET(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const { searchParams } = new URL(request.url);
    const action = searchParams.get("action");

    if (action === "verify") {
      // Merkle verification endpoint
      const leafHash = searchParams.get("leafHash");
      const proof = searchParams.get("proof")?.split(",") || [];
      const root = searchParams.get("root");

      if (!leafHash || !root) {
        return NextResponse.json(
          { error: "Missing leafHash or root for verification" },
          { status: 400 }
        );
      }

      const isValid = verifyMerkleProof(root, leafHash, proof);
      return NextResponse.json({
        valid: isValid,
        leafHash,
        root,
        proofLength: proof.length,
      });
    }

    // Get specific threat by ID
    const threat = await getThreatById(params.id);
    if (!threat) {
      return NextResponse.json(
        { error: "Threat not found" },
        { status: 404 }
      );
    }

    // Decrypt the data
    let decryptedData = null;
    try {
      decryptedData = JSON.parse(decryptData(threat.encrypted, threat.iv));
    } catch (error) {
      console.error("Decryption failed:", error);
    }

    // Calculate Merkle proof
    const threats = await loadThreats();
    const leaves = threats.map((t) => t.leafHash);
    const leafIndex = threats.findIndex((t) => t.id === params.id);
    const { getMerkleProof } = await import("@/app/lib/merkle-utils");
    const proof = getMerkleProof(leaves, leafIndex);
    const merkleRoot = buildMerkleRoot(leaves);

    return NextResponse.json({
      id: threat.id,
      type: threat.type,
      source: threat.source,
      timestamp: threat.timestamp,
      metadata: threat.metadata,
      decryptedData,
      ipfsHash: threat.ipfsHash,
      leafHash: threat.leafHash,
      merkleRoot,
      proof,
    });
  } catch (error) {
    console.error("Admin threat detail error:", error);
    return NextResponse.json(
      { error: "Failed to fetch threat details", details: (error as Error).message },
      { status: 500 }
    );
  }
}
