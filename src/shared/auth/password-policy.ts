/**
 * Password policy (docs/RBAC_SECURITY.md §5). Pure and client-safe, so the same
 * rules can drive live hints in the browser and enforcement on the server.
 * Follows NIST SP 800-63B: favour length, block obvious choices, no forced
 * character-class mixing.
 */
export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 128; // cap input to bound hashing cost

const COMMON = new Set([
  "password",
  "password1",
  "password12",
  "password123",
  "passw0rd123",
  "1234567890",
  "12345678910",
  "0123456789",
  "qwertyuiop",
  "qwerty12345",
  "1q2w3e4r5t",
  "iloveyou12",
  "letmein123",
  "welcome123",
  "admin12345",
  "administrator",
  "changeme123",
  "hiilaid123",
  "hiilaid2026",
  "hams123456",
]);

export type PasswordContext = { username?: string | null };

/** Returns human-readable problems; an empty array means the password is acceptable. */
export function passwordPolicyErrors(password: string, ctx: PasswordContext = {}): string[] {
  const errors: string[] = [];
  const lower = password.toLowerCase();

  if (password.length < PASSWORD_MIN_LENGTH) {
    errors.push(`Use at least ${PASSWORD_MIN_LENGTH} characters.`);
  }
  if (password.length > PASSWORD_MAX_LENGTH) {
    errors.push(`Use at most ${PASSWORD_MAX_LENGTH} characters.`);
  }
  if (password.length > 0 && new Set(password).size < 4) {
    errors.push("Use more varied characters.");
  }
  if (COMMON.has(lower)) {
    errors.push("This password is too common.");
  }
  const username = ctx.username?.trim().toLowerCase();
  if (username && username.length >= 3 && lower.includes(username)) {
    errors.push("Do not include your username.");
  }
  return errors;
}
