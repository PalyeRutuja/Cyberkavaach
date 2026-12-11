import hre from "hardhat";
const { ethers } = hre;
import * as crypto from "crypto";

// ─── Config ───────────────────────────────────────────────
const CONTRACT_ADDRESS = process.env.NEXT_PUBLIC_MERKLE_CONTRACT_ADDRESS || process.env.CONTRACT_ADDRESS || "0x0000000000000000000000000000000000000000";
const BATCH_SIZE = 8; // threats per batch (keep small for gas)

// ─── Dummy threat data ────────────────────────────────────
const DUMMY_THREATS = [
  { type: "deepfake",         source: "upload/face_swap_video_001.mp4",       confidence: 0.94 },
  { type: "deepfake",         source: "upload/ai_generated_portrait_002.jpg", confidence: 0.88 },
  { type: "phishing",         source: "http://fake-bank-login.xyz/verify",    confidence: 0.97 },
  { type: "phishing",         source: "http://paypal-secure-update.ru/login", confidence: 0.91 },
  { type: "prompt_injection", source: "chat/session_4821/msg_99",             confidence: 0.85 },
  { type: "prompt_injection", source: "chat/session_1234/msg_42",             confidence: 0.79 },
  { type: "honeypot",         source: "ip/192.168.1.254/port/22",             confidence: 0.99 },
  { type: "honeypot",         source: "ip/10.0.0.1/port/3389",               confidence: 0.93 },
  { type: "deepfake",         source: "upload/voice_clone_sample_003.wav",    confidence: 0.76 },
  { type: "phishing",         source: "http://amazon-gift-cards-free.tk",     confidence: 0.89 },
  { type: "prompt_injection", source: "api/v1/chat/completion/req_7832",      confidence: 0.82 },
  { type: "honeypot",         source: "ip/172.16.0.5/port/445",              confidence: 0.96 },
];

// ─── Helpers ─────────────────────────────────────────────

function hashThreat(threat: { type: string; source: string; confidence: number }): string {
  const data = JSON.stringify({
    type:       threat.type,
    source:     threat.source,
    confidence: threat.confidence,
    timestamp:  Date.now(),
  });
  return "0x" + crypto.createHash("sha256").update(data).digest("hex");
}

function buildMerkleTree(leaves: string[]): { root: string; proofs: string[][] } {
  if (leaves.length === 0) throw new Error("No leaves");

  // Pad to power of 2
  let level = [...leaves];
  while (level.length & (level.length - 1)) {
    level.push(level[level.length - 1]); // duplicate last
  }

  const tree: string[][] = [level];

  while (level.length > 1) {
    const next: string[] = [];
    for (let i = 0; i < level.length; i += 2) {
      const left  = Buffer.from(level[i].slice(2),     "hex");
      const right = Buffer.from(level[i + 1].slice(2), "hex");
      // Sort for canonical ordering (matches OpenZeppelin MerkleProof)
      const combined = Buffer.compare(left, right) <= 0
        ? Buffer.concat([left, right])
        : Buffer.concat([right, left]);
      next.push("0x" + crypto.createHash("sha256").update(combined).digest("hex"));
    }
    tree.push(next);
    level = next;
  }

  const root = tree[tree.length - 1][0];

  // Build proofs for each original leaf
  const proofs: string[][] = leaves.map((_, idx) => {
    const proof: string[] = [];
    let index = idx;
    for (let d = 0; d < tree.length - 1; d++) {
      const sibling = index % 2 === 0 ? index + 1 : index - 1;
      if (sibling < tree[d].length) {
        proof.push(tree[d][sibling]);
      }
      index = Math.floor(index / 2);
    }
    return proof;
  });

  return { root, proofs };
}

// ─── Main ─────────────────────────────────────────────────

async function main() {
  const [signer] = await ethers.getSigners();
  console.log(`\n🔑 Using account: ${signer.address}`);
  const balance = await ethers.provider.getBalance(signer.address);
  console.log(`💰 Balance: ${ethers.formatEther(balance)} ETH\n`);

  // Load contract ABI
  const artifact = await hre.artifacts.readArtifact("CyberKavachMerkleRegistry");
  const contract = new ethers.Contract(CONTRACT_ADDRESS, artifact.abi, signer);

  // ── Batch 1 ──────────────────────────────────────────
  console.log("━".repeat(55));
  console.log(`📦 Preparing Batch 1 (${BATCH_SIZE} threats)...`);

  const batch1 = DUMMY_THREATS.slice(0, BATCH_SIZE);
  const batch1Hashes = batch1.map(hashThreat);

  console.log("\n  Threat hashes:");
  batch1.forEach((t, i) => {
    console.log(`  [${i+1}] ${t.type.padEnd(18)} ${batch1Hashes[i].slice(0, 18)}... (confidence: ${(t.confidence*100).toFixed(0)}%)`);
  });

  const { root: root1 } = buildMerkleTree(batch1Hashes);

  // Count by type
  const counts1 = [
    batch1.filter(t => t.type === "deepfake").length,
    batch1.filter(t => t.type === "phishing").length,
    batch1.filter(t => t.type === "prompt_injection").length,
    batch1.filter(t => t.type === "honeypot").length,
  ];

  const batchId1 = `BATCH-${Date.now()}-001`;
  console.log(`\n  Merkle root: ${root1}`);
  console.log(`  Batch ID:    ${batchId1}`);
  console.log(`  Counts:      deepfake=${counts1[0]} phishing=${counts1[1]} injection=${counts1[2]} honeypot=${counts1[3]}`);

  console.log("\n  📡 Submitting Batch 1 to blockchain...");
  const tx1 = await contract.storeMerkleRoot(root1, batchId1, BATCH_SIZE, counts1);
  console.log(`  ⏳ Tx hash: ${tx1.hash}`);
  const receipt1 = await tx1.wait();
  console.log(`  ✅ Confirmed in block ${receipt1.blockNumber} (gas used: ${receipt1.gasUsed.toString()})`);

  // ── Batch 2 ──────────────────────────────────────────
  console.log("\n" + "━".repeat(55));
  console.log(`📦 Preparing Batch 2 (${DUMMY_THREATS.length - BATCH_SIZE} threats)...`);

  const batch2 = DUMMY_THREATS.slice(BATCH_SIZE);
  const batch2Hashes = batch2.map(hashThreat);

  console.log("\n  Threat hashes:");
  batch2.forEach((t, i) => {
    console.log(`  [${i+1}] ${t.type.padEnd(18)} ${batch2Hashes[i].slice(0, 18)}... (confidence: ${(t.confidence*100).toFixed(0)}%)`);
  });

  const { root: root2, proofs: proofs2 } = buildMerkleTree(batch2Hashes);

  const counts2 = [
    batch2.filter(t => t.type === "deepfake").length,
    batch2.filter(t => t.type === "phishing").length,
    batch2.filter(t => t.type === "prompt_injection").length,
    batch2.filter(t => t.type === "honeypot").length,
  ];

  const batchId2 = `BATCH-${Date.now()}-002`;
  console.log(`\n  Merkle root: ${root2}`);
  console.log(`  Batch ID:    ${batchId2}`);
  console.log(`  Counts:      deepfake=${counts2[0]} phishing=${counts2[1]} injection=${counts2[2]} honeypot=${counts2[3]}`);

  console.log("\n  📡 Submitting Batch 2 to blockchain...");
  const tx2 = await contract.storeMerkleRoot(root2, batchId2, batch2.length, counts2);
  console.log(`  ⏳ Tx hash: ${tx2.hash}`);
  const receipt2 = await tx2.wait();
  console.log(`  ✅ Confirmed in block ${receipt2.blockNumber} (gas used: ${receipt2.gasUsed.toString()})`);

  // ── Verify a threat ──────────────────────────────────
  console.log("\n" + "━".repeat(55));
  console.log("🔍 Verifying Threat 1 from Batch 2 (merkle proof)...");
  const leafToVerify = batch2Hashes[0];
  const proofForLeaf = proofs2[0];
  console.log(`  Leaf:  ${leafToVerify}`);
  console.log(`  Proof: [${proofForLeaf.map(p => p.slice(0,10)+"...").join(", ")}]`);
  const isValid = await contract.verifyThreat(leafToVerify, root2, proofForLeaf);
  console.log(`  Result: ${isValid ? "VALID ✅" : "INVALID ❌"}`);

  // ── Final stats ──────────────────────────────────────
  console.log("\n" + "━".repeat(55));
  console.log("📊 On-chain statistics:");
  const stats = await contract.getThreatStats();
  console.log(`  Total batches:           ${stats.totalBatches}`);
  console.log(`  Total threats on-chain:  ${stats.totalThreats}`);
  console.log(`  Deepfakes:               ${stats.deepfakeCount}`);
  console.log(`  Phishing:                ${stats.phishingCount}`);
  console.log(`  Prompt injections:       ${stats.promptInjectionCount}`);
  console.log(`  Honeypots:               ${stats.honeypotCount}`);

  console.log("\n" + "━".repeat(55));
  console.log("🎉 Done! View your transactions:");
  console.log(`  https://hoodi.etherscan.io/address/${CONTRACT_ADDRESS}`);
  console.log(`  Batch 1 tx: https://hoodi.etherscan.io/tx/${tx1.hash}`);
  console.log(`  Batch 2 tx: https://hoodi.etherscan.io/tx/${tx2.hash}`);
}

main().catch((err) => {
  console.error("❌ Error:", err.message || err);
  process.exitCode = 1;
});
