// Scrambles numbers so only the private link opens them.
// LOCK is the public half of the private link's key: it can only scramble, so this file can lock the numbers but never read them back.
import { createCipheriv, createECDH, createHash, randomBytes } from "node:crypto";
const LOCK = "BNLZJqG4Y-XBcSfvBzn_qIwIzSCgrThmxtZhSWEW67gmHe6jzAlDcetK-NgtJNSL_m7Gu4eMV5lSJVlSOpEVc9A";
export const lock = (data) => {
  const once = createECDH("prime256v1"), mine = once.generateKeys(), iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", createHash("sha256").update(once.computeSecret(Buffer.from(LOCK, "base64url"))).digest(), iv);
  return Buffer.concat([mine, iv, c.update(JSON.stringify(data)), c.final(), c.getAuthTag()]).toString("base64url");
};
