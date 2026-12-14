import { createHmac } from "node:crypto";
import { describe, expect, mock, test } from "bun:test";

// The route lives on the server boundary; in a plain `bun test` process
// `server-only` throws because there is no react-server condition. Mock it so
// the handler's auth/validation logic can be tested without a Next runtime.
mock.module("server-only", () => ({}));
const { handleKnowledgeSearchRequest } = await import("@repo/api/retrieval");

const PATH = "/api/agent/internal/knowledge";
const SECRET = process.env.HARNESS_INTERNAL_AUTH_SECRET ?? "web-test-secret-0123456789abcdefghij";
process.env.HARNESS_INTERNAL_AUTH_SECRET = SECRET;

function signedRequest(
  body: string,
  options: { timestamp?: string; signature?: string } = {},
): Request {
  const timestamp = options.timestamp ?? String(Date.now());
  const signature =
    options.signature ??
    createHmac("sha256", SECRET).update(`${timestamp}\nPOST\n${PATH}\n${body}`).digest("base64url");
  return new Request(`http://127.0.0.1:3000${PATH}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-trustpay-harness-timestamp": timestamp,
      "x-trustpay-harness-signature": signature,
    },
    body,
  });
}

describe("knowledge search route auth", () => {
  test("rejects a request without a signature", async () => {
    const response = await handleKnowledgeSearchRequest(
      new Request(`http://127.0.0.1:3000${PATH}`, { method: "POST", body: "{}" }),
    );
    expect(response.status).toBe(401);
  });

  test("rejects a stale timestamp", async () => {
    const response = await handleKnowledgeSearchRequest(
      signedRequest("{}", { timestamp: String(Date.now() - 10 * 60 * 1000) }),
    );
    expect(response.status).toBe(401);
  });

  test("rejects a wrong signature", async () => {
    const response = await handleKnowledgeSearchRequest(
      signedRequest("{}", { signature: "A".repeat(43) }),
    );
    expect(response.status).toBe(401);
  });

  test("accepts a valid signature and rejects an invalid body", async () => {
    const response = await handleKnowledgeSearchRequest(signedRequest("not-json"));
    expect(response.status).toBe(400);
  });

  test("rejects non-POST requests", async () => {
    const response = await handleKnowledgeSearchRequest(
      new Request(`http://127.0.0.1:3000${PATH}`, { method: "GET" }),
    );
    expect(response.status).toBe(405);
  });
});
