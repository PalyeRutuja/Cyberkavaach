const PINATA_JWT = process.env.PINATA_JWT || "";
const PINATA_API_URL = "https://api.pinata.cloud/pinning/pinJSONToIPFS";

export async function uploadToIPFS(data: object): Promise<string> {
  if (!PINATA_JWT) {
    console.warn("Pinata JWT not configured, using mock IPFS hash");
    return `Qm${Math.random().toString(36).substring(2, 15)}${Math.random().toString(36).substring(2, 15)}`;
  }

  try {
    const response = await fetch(PINATA_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${PINATA_JWT}`,
      },
      body: JSON.stringify({
        pinataContent: data,
        pinataMetadata: {
          name: `cyberkavach-threat-${Date.now()}`,
        },
      }),
    });

    if (!response.ok) {
      throw new Error(`IPFS upload failed: ${response.status}`);
    }

    const result = await response.json();
    return result.IpfsHash;
  } catch (error) {
    console.error("IPFS upload error:", error);
    return `Qm${Math.random().toString(36).substring(2, 15)}${Math.random().toString(36).substring(2, 15)}`;
  }
}

export async function fetchFromIPFS(hash: string): Promise<any> {
  if (!hash || hash.startsWith("QmMock")) {
    return null;
  }

  const gateways = [
    `https://gateway.pinata.cloud/ipfs/${hash}`,
    `https://ipfs.io/ipfs/${hash}`,
  ];

  for (const gateway of gateways) {
    try {
      const response = await fetch(gateway, { timeout: 10000 } as any);
      if (response.ok) {
        return await response.json();
      }
    } catch (error) {
      console.warn(`Failed to fetch from ${gateway}:`, error);
    }
  }

  return null;
}
