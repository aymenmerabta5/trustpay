import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { RetrievalError } from "@repo/services/retrieval";

/**
 * Signed internal endpoint used by the harness agent tool.
 *
 * The harness and the web app share HARNESS_INTERNAL_AUTH_SECRET. Requests are
 * signed over `timestamp\nPOST\npath\nbody` with HMAC-SHA256 (base64url) and
 * must be fresh within five minutes. There is no user principal: the endpoint
 * only reads the shared, non-tenant knowledge base.
 */

export const KNOWLEDGE_SEARCH_PATH = "/api/agent/internal/knowledge";
const MAX_BODY_BYTES = 8 * 1024;
const TIMESTAMP_WINDOW_MS = 5 * 60 * 1000;

const requestSchema = z.object({
  query: z.string().min(2).max(512),
  locale: z.enum(["en", "fr", "ar"]).optional(),
  limit: z.number().int().min(1).max(10).optional(),
});

function json(status: number, value: unknown): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function signatureOf(secret: string, timestamp: string, body: string): string {
  return createHmac("sha256", secret)
    .update(`${timestamp}\nPOST\n${KNOWLEDGE_SEARCH_PATH}\n${body}`)
    .digest("base64url");
}

function signatureMatches(expected: string, received: string): boolean {
  const left = Buffer.from(expected);
  const right = Buffer.from(received);
  return left.length === right.length && timingSafeEqual(left, right);
}

export async function handleKnowledgeSearchRequest(request: Request): Promise<Response> {
  if (request.method !== "POST") return json(405, { error: "method_not_allowed" });

  const secret = process.env.HARNESS_INTERNAL_AUTH_SECRET;
  if (!secret || secret.startsWith("REPLACE_WITH")) {
    return json(503, { error: "retrieval_auth_not_configured" });
  }
  const timestamp = request.headers.get("x-trustpay-harness-timestamp");
  const signature = request.headers.get("x-trustpay-harness-signature");
  if (!timestamp || !/^\d{13}$/.test(timestamp) || !signature) {
    return json(401, { error: "invalid_signature" });
  }
  if (Math.abs(Date.now() - Number(timestamp)) > TIMESTAMP_WINDOW_MS) {
    return json(401, { error: "stale_timestamp" });
  }
  const body = await request.text();
  if (Buffer.byteLength(body, "utf8") > MAX_BODY_BYTES) {
    return json(413, { error: "payload_too_large" });
  }
  if (!signatureMatches(signatureOf(secret, timestamp, body), signature)) {
    return json(401, { error: "invalid_signature" });
  }

  let input: z.infer<typeof requestSchema>;
  try {
    input = requestSchema.parse(JSON.parse(body));
  } catch {
    return json(400, { error: "invalid_request" });
  }

  try {
    // Loaded lazily: rejected requests must not touch the database or models.
    const { createRetrievalRuntime } = await import("../adapters/retrieval/runtime");
    const runtime = createRetrievalRuntime();
    const result = await runtime.retrieval.search({
      query: input.query,
      locale: input.locale,
      limit: input.limit,
    });
    return json(200, {
      ok: true,
      query: result.query,
      chunks: result.chunks.map((chunk) => ({
        chunkId: chunk.citation.chunkId,
        citation: chunk.citation.label,
        title: chunk.title,
        sectionHeading: chunk.sectionHeading,
        content: chunk.content,
        documentType: chunk.documentType,
        authorityLevel: chunk.authorityLevel,
        score: chunk.scores.rrf,
      })),
      diagnostics: result.diagnostics,
    });
  } catch (error) {
    if (error instanceof RetrievalError) {
      const status =
        error.code === "RETRIEVAL_INVALID_REQUEST"
          ? 400
          : error.code === "RETRIEVAL_NOT_CONFIGURED"
            ? 503
            : error.code === "RETRIEVAL_INDEX_EMPTY"
              ? 404
              : error.code === "RETRIEVAL_EMBEDDING_FAILED"
                ? 502
                : 500;
      return json(status, { error: error.code });
    }
    return json(500, { error: "retrieval_failed" });
  }
}
