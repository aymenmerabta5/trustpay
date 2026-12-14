import { describe, expect, it } from "bun:test";
import { classifyHarnessFacadeRequest } from "../src/harness/policy";

function request(path: string, init?: RequestInit): Request {
  return new Request("http://localhost:3000" + path, init);
}

describe("Harness facade request classification", () => {
  it("maps both public protocol prefixes onto the same upstream routes", () => {
    for (const prefix of ["/api/agent/harness/v1", "/api/agent/eve/v1"]) {
      expect(classifyHarnessFacadeRequest(request(prefix + "/info"))).toEqual({
        ok: true,
        route: {
          kind: "info",
          method: "GET",
          search: "",
          sessionId: null,
          upstreamPath: "/eve/v1/info",
        },
      });
      expect(
        classifyHarnessFacadeRequest(request(prefix + "/session", { method: "POST" })),
      ).toEqual({
        ok: true,
        route: {
          kind: "create",
          method: "POST",
          search: "",
          sessionId: null,
          upstreamPath: "/eve/v1/session",
        },
      });
      expect(
        classifyHarnessFacadeRequest(
          request(prefix + "/session/wrun_abc/stream?startIndex=3&includeTailIndex=1"),
        ),
      ).toEqual({
        ok: true,
        route: {
          kind: "stream",
          method: "GET",
          search: "?startIndex=3&includeTailIndex=1",
          sessionId: "wrun_abc",
          upstreamPath: "/eve/v1/session/wrun_abc/stream",
        },
      });
    }
  });

  it("rejects unknown protocol prefixes", () => {
    expect(classifyHarnessFacadeRequest(request("/api/agent/other/v1/info"))).toEqual({
      ok: false,
      status: 404,
    });
    expect(classifyHarnessFacadeRequest(request("/api/agent/eve/v2/info"))).toEqual({
      ok: false,
      status: 404,
    });
  });

  it("rejects wrong methods and invalid stream search", () => {
    expect(
      classifyHarnessFacadeRequest(request("/api/agent/eve/v1/session", { method: "GET" })),
    ).toEqual({ ok: false, status: 405 });
    expect(
      classifyHarnessFacadeRequest(
        request("/api/agent/eve/v1/session/wrun_abc/stream?startIndex=1&startIndex=2"),
      ),
    ).toEqual({ ok: false, status: 404 });
    expect(
      classifyHarnessFacadeRequest(request("/api/agent/harness/v1/session/wrun_abc/reset?x=1")),
    ).toEqual({ ok: false, status: 404 });
  });
});
