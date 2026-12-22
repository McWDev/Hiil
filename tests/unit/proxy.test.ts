import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { proxy } from "@/proxy";
import { SESSION_COOKIE } from "@/src/shared/auth/cookie";

const req = (path: string, withCookie = false) =>
  new NextRequest(new URL(path, "http://localhost:3000"), {
    headers: withCookie ? { cookie: `${SESSION_COOKIE}=abc` } : {},
  });

describe("proxy (optimistic route protection)", () => {
  it("sends signed-out visitors of protected pages to /login with next", () => {
    const res = proxy(req("/dashboard?tab=1"));
    expect(res.status).toBe(307);
    const to = new URL(res.headers.get("location")!);
    expect(to.pathname).toBe("/login");
    expect(to.searchParams.get("next")).toBe("/dashboard?tab=1");
  });

  it("lets signed-out visitors open /login", () => {
    expect(proxy(req("/login")).headers.get("location")).toBeNull();
  });

  it("routes / by sign-in state", () => {
    expect(new URL(proxy(req("/")).headers.get("location")!).pathname).toBe("/login");
    expect(new URL(proxy(req("/", true)).headers.get("location")!).pathname).toBe("/dashboard");
  });

  it("lets requests with a session cookie through (the DAL does the real check)", () => {
    expect(proxy(req("/account/password", true)).headers.get("location")).toBeNull();
  });
});
