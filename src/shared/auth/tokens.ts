import "server-only";
import { createHash, randomBytes } from "node:crypto";

/** 256-bit random token, URL/cookie safe. Give it to the user; store only its hash. */
export function generateToken(): string {
  return randomBytes(32).toString("base64url");
}

/** SHA-256 hex of a token: what the database stores and looks up. */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
