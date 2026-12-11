"use client";

export interface BlockchainSubmission {
  type: string;
  source: string;
  data: any;
  timestamp: string;
  metadata?: Record<string, any>;
}

export async function submitToBlockchain(submission: BlockchainSubmission): Promise<{
  success: boolean;
  threatId?: string;
  ipfsHash?: string;
  merkleRoot?: string;
  error?: string;
}> {
  try {
    const response = await fetch("/api/admin/threats", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(submission),
    });

    const data = await response.json();

    if (!response.ok) {
      return {
        success: false,
        error: data.error || "Failed to submit to blockchain",
      };
    }

    return {
      success: true,
      threatId: data.threatId,
      ipfsHash: data.ipfsHash,
      merkleRoot: data.merkleRoot,
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Network error",
    };
  }
}

export function getSubmissionButtonConfig(detected: boolean) {
  if (!detected) {
    return {
      show: false,
      label: "",
      variant: "outline" as const,
    };
  }

  return {
    show: true,
    label: "Submit to Blockchain",
    variant: "outline" as const,
  };
}
