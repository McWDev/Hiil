const FALLBACK = "/dashboard";
const BASE = "http://hams.invalid";

/**
 * Only allow same-origin relative paths (prevents open redirects).
 * Parsing with the URL parser catches tricks the browser would also apply:
 * "//evil.com", "/\\evil.com", and "/\t/evil.com" (tabs/newlines are stripped).
 */
export function safeNextPath(next: string | null | undefined, fallback = FALLBACK): string {
  if (!next || !next.startsWith("/") || next.length > 2048) return fallback;
  try {
    const url = new URL(next, BASE);
    if (url.origin !== BASE) return fallback;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}
