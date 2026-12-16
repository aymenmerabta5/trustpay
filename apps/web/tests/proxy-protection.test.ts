import { describe, expect, it } from "bun:test";
import { isProtectedPath } from "../src/proxy";

describe("proxy protected paths", () => {
  it("protects workspace routes and their subtrees", () => {
    for (const path of [
      "/dashboard",
      "/dashboard/anything",
      "/wallet",
      "/wallet/top-up",
      "/send",
      "/recurring",
      "/disputes",
      "/disputes/123",
      "/merchant",
      "/merchant/products",
      "/transactions",
      "/transactions/123",
      "/notifications",
      "/risk",
      "/profile",
      "/settings",
      "/settings/developer",
      "/admin",
      "/admin/users",
      "/agent",
    ]) {
      expect(isProtectedPath(path)).toBe(true);
    }
  });

  it("protects the /pay and /request index pages only", () => {
    expect(isProtectedPath("/pay")).toBe(true);
    expect(isProtectedPath("/pay/")).toBe(true);
    expect(isProtectedPath("/request")).toBe(true);
    expect(isProtectedPath("/request/")).toBe(true);
    expect(isProtectedPath("/pay/token-123")).toBe(false);
    expect(isProtectedPath("/request/token-123")).toBe(false);
  });

  it("leaves public routes open", () => {
    for (const path of [
      "/",
      "/auth/sign-in",
      "/auth/sign-up",
      "/2fa",
      "/maintenance",
      "/invoices/123",
      "/api/health",
    ]) {
      expect(isProtectedPath(path)).toBe(false);
    }
  });

  it("does not match paths that merely share a prefix", () => {
    expect(isProtectedPath("/dashboard-ish")).toBe(false);
    expect(isProtectedPath("/wallets")).toBe(false);
    expect(isProtectedPath("/payments")).toBe(false);
  });
});
