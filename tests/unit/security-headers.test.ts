import { describe, expect, it } from "vitest";
import { contentSecurityPolicy, securityHeaders } from "@/src/shared/http/security-headers";

const asMap = (isDev: boolean) => new Map(securityHeaders(isDev).map((h) => [h.key, h.value]));

describe("security headers", () => {
  it("sets the baseline headers in production", () => {
    const h = asMap(false);
    expect(h.get("X-Content-Type-Options")).toBe("nosniff");
    expect(h.get("X-Frame-Options")).toBe("DENY");
    expect(h.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(h.get("Strict-Transport-Security")).toContain("max-age=63072000");
    expect(h.get("Permissions-Policy")).toContain("camera=()");
  });

  it("does not send HSTS in development", () => {
    expect(asMap(true).has("Strict-Transport-Security")).toBe(false);
  });

  it("CSP blocks framing, plugins and foreign form posts", () => {
    const csp = contentSecurityPolicy(false);
    for (const d of ["default-src 'self'", "frame-ancestors 'none'", "object-src 'none'", "form-action 'self'", "base-uri 'self'"]) {
      expect(csp).toContain(d);
    }
  });

  it("only allows eval in development", () => {
    expect(contentSecurityPolicy(true)).toContain("'unsafe-eval'");
    expect(contentSecurityPolicy(false)).not.toContain("'unsafe-eval'");
    expect(contentSecurityPolicy(false)).toContain("upgrade-insecure-requests");
  });
});
