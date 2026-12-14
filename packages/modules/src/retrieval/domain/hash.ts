import { createHash } from "node:crypto";

export function sha256Hex(...parts: readonly string[]): string {
  const hash = createHash("sha256");
  for (const part of parts) {
    hash.update(part, "utf8");
    hash.update("\u0000");
  }
  return hash.digest("hex");
}

export function shortHash(...parts: readonly string[]): string {
  return sha256Hex(...parts).slice(0, 16);
}
