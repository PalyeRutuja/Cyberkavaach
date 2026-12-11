import { NextResponse } from "next/server";
import { ethers } from "ethers";
import { MERKLE_ROOT_ABI, MERKLE_ROOT_CONTRACT_ADDRESS } from "@/app/lib/merkle-contract";

export async function POST(request: Request) {
  try {
    const { merkleRoot, privateKey } = await request.json();

    if (!merkleRoot) {
      return NextResponse.json(
        { error: "Missing merkleRoot" },
        { status: 400 }
      );
    }

    if (MERKLE_ROOT_CONTRACT_ADDRESS === "0x0000000000000000000000000000000000000000") {
      return NextResponse.json(
        { error: "Contract address not configured" },
        { status: 400 }
      );
    }

    const rpcUrl = process.env.BLOCKCHAIN_RPC_URL || "https://ethereum-hoodi-rpc.publicnode.com";
    const provider = new ethers.JsonRpcProvider(rpcUrl);

    // Use provided private key or fall back to env
    const key = privateKey || process.env.PRIVATE_KEY;
    if (!key) {
      return NextResponse.json(
        { error: "No private key available" },
        { status: 400 }
      );
    }

    const wallet = new ethers.Wallet(key, provider);
    const contract = new ethers.Contract(
      MERKLE_ROOT_CONTRACT_ADDRESS,
      MERKLE_ROOT_ABI,
      wallet
    );

    // Convert hex string to bytes32
    const rootBytes = ethers.zeroPadValue(merkleRoot, 32);

    const tx = await contract.storeMerkleRoot(rootBytes);
    const receipt = await tx.wait();

    return NextResponse.json({
      success: true,
      transactionHash: receipt.hash,
      blockNumber: receipt.blockNumber,
      merkleRoot,
    });
  } catch (error) {
    console.error("Contract store error:", error);
    return NextResponse.json(
      { error: "Failed to store Merkle root", details: (error as Error).message },
      { status: 500 }
    );
  }
}

export async function GET() {
  try {
    if (MERKLE_ROOT_CONTRACT_ADDRESS === "0x0000000000000000000000000000000000000000") {
      return NextResponse.json(
        { error: "Contract address not configured" },
        { status: 400 }
      );
    }

    const rpcUrl = process.env.BLOCKCHAIN_RPC_URL || "https://ethereum-hoodi-rpc.publicnode.com";
    const provider = new ethers.JsonRpcProvider(rpcUrl);
    const contract = new ethers.Contract(
      MERKLE_ROOT_CONTRACT_ADDRESS,
      MERKLE_ROOT_ABI,
      provider
    );

    const root = await contract.getMerkleRoot();

    return NextResponse.json({
      merkleRoot: root,
      contractAddress: MERKLE_ROOT_CONTRACT_ADDRESS,
    });
  } catch (error) {
    console.error("Contract fetch error:", error);
    return NextResponse.json(
      { error: "Failed to fetch Merkle root", details: (error as Error).message },
      { status: 500 }
    );
  }
}
