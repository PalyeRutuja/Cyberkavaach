import crypto from "crypto";

const AES_KEY = process.env.ADMIN_AES_KEY || "cyberkavach-secret-key-32-chars!";

function getKey(): Buffer {
  return crypto.scryptSync(AES_KEY, "salt", 32);
}

export function encryptData(data: string): { encrypted: string; iv: string } {
  const iv = crypto.randomBytes(16);
  const key = getKey();
  const cipher = crypto.createCipheriv("aes-256-cbc", key, iv);
  let encrypted = cipher.update(data, "utf8", "hex");
  encrypted += cipher.final("hex");
  return {
    encrypted,
    iv: iv.toString("hex"),
  };
}

export function decryptData(encrypted: string, iv: string): string {
  const key = getKey();
  const decipher = crypto.createDecipheriv("aes-256-cbc", key, Buffer.from(iv, "hex"));
  let decrypted = decipher.update(encrypted, "hex", "utf8");
  decrypted += decipher.final("utf8");
  return decrypted;
}
