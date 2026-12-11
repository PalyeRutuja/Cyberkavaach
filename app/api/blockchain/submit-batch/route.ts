import { NextRequest, NextResponse } from "next/server";

const HOODI_RPC    = "https://ethereum-hoodi-rpc.publicnode.com";
const CONTRACT_ADDRESS = process.env.NEXT_PUBLIC_MERKLE_CONTRACT_ADDRESS || process.env.CONTRACT_ADDRESS || "0x0000000000000000000000000000000000000000";
const GAS_BUFFER_NUMERATOR = BigInt(130);
const GAS_BUFFER_DENOMINATOR = BigInt(100);

// MerkleRootStorage.sol ABI - only takes merkleRoot
const CONTRACT_ABI = [
  {
    "inputs": [
      { "internalType": "bytes32", "name": "_merkleRoot", "type": "bytes32" }
    ],
    "name": "storeMerkleRoot",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  }
];

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  if (typeof error === "object" && error !== null && "message" in error) {
    const value = (error as { message?: unknown }).message;
    if (typeof value === "string") {
      return value;
    }
  }
  return "Unknown error";
}

function getShortErrorMessage(error: unknown): string | null {
  if (typeof error === "object" && error !== null && "shortMessage" in error) {
    const value = (error as { shortMessage?: unknown }).shortMessage;
    if (typeof value === "string") {
      return value;
    }
  }
  return null;
}

export async function POST(req: NextRequest) {
  try {
    const { merkleRoot } = await req.json();

    if (!merkleRoot) {
      return NextResponse.json({ error: "Missing merkleRoot" }, { status: 400 });
    }

    const privateKey = process.env.PRIVATE_KEY;
    if (!privateKey) {
      return NextResponse.json({ error: "PRIVATE_KEY not set in .env" }, { status: 500 });
    }

    if (CONTRACT_ADDRESS === "0x0000000000000000000000000000000000000000") {
      return NextResponse.json({ error: "Contract address not configured" }, { status: 400 });
    }

    // Use ethers for proper ABI encoding
    const { ethers } = await import("ethers");

    const provider = new ethers.JsonRpcProvider(HOODI_RPC);
    const wallet   = new ethers.Wallet(
      privateKey.startsWith("0x") ? privateKey : "0x" + privateKey,
      provider
    );

    const contract = new ethers.Contract(CONTRACT_ADDRESS, CONTRACT_ABI, wallet);

    // Validate merkle root is bytes32 (0x + 64 hex chars)
    const root = merkleRoot.startsWith("0x") ? merkleRoot : "0x" + merkleRoot;
    if (root.length !== 66) {
      return NextResponse.json({ error: `Invalid merkle root length: ${root.length} (expected 66)` }, { status: 400 });
    }

    console.log("Submitting merkle root to Hoodi:", { root, contract: CONTRACT_ADDRESS });

    // Estimate gas first
    let gasEstimate: bigint;
    try {
      gasEstimate = await contract.storeMerkleRoot.estimateGas(root);
      console.log("Gas estimate:", gasEstimate.toString());
    } catch (estimateErr: unknown) {
      return NextResponse.json({
        error: `Contract would revert: ${getErrorMessage(estimateErr)}`,
        hint: "Possible causes: wallet not admin, or invalid root format"
      }, { status: 400 });
    }

    // Send transaction with 30% gas buffer
    const tx = await contract.storeMerkleRoot(root, {
      gasLimit: (gasEstimate * GAS_BUFFER_NUMERATOR) / GAS_BUFFER_DENOMINATOR,
    });

    console.log("TX sent:", tx.hash);
    const receipt = await tx.wait();
    console.log("TX confirmed:", receipt.blockNumber);

    return NextResponse.json({
      txHash:      receipt.hash,
      blockNumber: receipt.blockNumber,
      gasUsed:     receipt.gasUsed.toString(),
    });

  } catch (err: unknown) {
    console.error("submit-batch error:", err);
    return NextResponse.json({
      error: getShortErrorMessage(err) || getErrorMessage(err) || "Submission failed"
    }, { status: 500 });
  }
}
