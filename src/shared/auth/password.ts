import "server-only";
import { hash, verify } from "@node-rs/argon2";

/**
 * Argon2id password hashing (docs/RBAC_SECURITY.md §5).
 * Parameters follow the OWASP baseline: 19 MiB memory, 2 iterations, 1 lane.
 * The algorithm and parameters are encoded in the hash string itself,
 * so they can be raised later without breaking existing hashes.
 */
const ARGON2_OPTIONS = {
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
  outputLen: 32,
} as const;

export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 128; // cap input to bound hashing cost

export async function hashPassword(plain: string): Promise<string> {
  return hash(plain, ARGON2_OPTIONS);
}

export async function verifyPassword(passwordHash: string, plain: string): Promise<boolean> {
  try {
    return await verify(passwordHash, plain);
  } catch {
    // Malformed hash: treat as a failed match, never as success.
    return false;
  }
}

/**
 * Used when the username does not exist, so that "unknown user" and
 * "wrong password" take the same time and cannot be told apart.
 */
let dummyHash: Promise<string> | undefined;
export async function burnPasswordCheck(plain: string): Promise<void> {
  dummyHash ??= hashPassword("hams-dummy-password-for-timing");
  await verifyPassword(await dummyHash, plain);
}
