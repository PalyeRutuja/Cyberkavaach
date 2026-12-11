import crypto from "crypto";

export function hashLeaf(data: string): string {
  return crypto.createHash("sha256").update(data).digest("hex");
}

export function hashPair(left: string, right: string): string {
  const combined = left < right ? left + right : right + left;
  return crypto.createHash("sha256").update(combined).digest("hex");
}

export function buildMerkleRoot(leaves: string[]): string {
  if (leaves.length === 0) return "";
  if (leaves.length === 1) return leaves[0];

  let level = [...leaves];
  while (level.length > 1) {
    const nextLevel: string[] = [];
    for (let i = 0; i < level.length; i += 2) {
      if (i + 1 < level.length) {
        nextLevel.push(hashPair(level[i], level[i + 1]));
      } else {
        nextLevel.push(level[i]);
      }
    }
    level = nextLevel;
  }

  return level[0];
}

export function getMerkleProof(leaves: string[], leafIndex: number): string[] {
  if (leaves.length <= 1) return [];

  const proof: string[] = [];
  let level = [...leaves];
  let index = leafIndex;

  while (level.length > 1) {
    const nextLevel: string[] = [];
    for (let i = 0; i < level.length; i += 2) {
      if (i === index || i + 1 === index) {
        const siblingIndex = i === index ? i + 1 : i;
        if (siblingIndex < level.length) {
          proof.push(level[siblingIndex]);
        }
      }

      if (i + 1 < level.length) {
        nextLevel.push(hashPair(level[i], level[i + 1]));
      } else {
        nextLevel.push(level[i]);
      }
    }

    index = Math.floor(index / 2);
    level = nextLevel;
  }

  return proof;
}

export function verifyMerkleProof(
  root: string,
  leaf: string,
  proof: string[]
): boolean {
  let current = leaf;
  for (const sibling of proof) {
    current = hashPair(current, sibling);
  }
  return current === root;
}
