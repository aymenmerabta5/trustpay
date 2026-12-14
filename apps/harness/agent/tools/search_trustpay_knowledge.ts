import { createHmac } from "node:crypto";
import { defineTool } from "eve/tools";
import { z } from "zod";

/**
 * Graph RAG search over TrustPay's knowledge base.
 *
 * The tool signs a request to the app's internal knowledge endpoint with the
 * shared harness secret; the app owns the database and Neo4j credentials and
 * returns ranked, cited passages. The agent composes the final answer.
 */

const KNOWLEDGE_PATH = "/api/agent/internal/knowledge";

const outputSchema = z.object({
  ok: z.boolean(),
  chunks: z.array(
    z.object({
      chunkId: z.string(),
      citation: z.string(),
      title: z.string(),
      sectionHeading: z.string(),
      content: z.string(),
      documentType: z.string(),
      authorityLevel: z.number(),
      score: z.number(),
    }),
  ),
  error: z.string().optional(),
});

export default defineTool({
  description:
    "Search TrustPay's knowledge base (Graph RAG over documents + knowledge graph) for platform facts: features, routes, fees, limits, payment statuses, holds, risk rules, disputes, refunds, merchant tools, API keys, webhooks and support answers. Returns ranked passages with citation ids. Use it before answering any TrustPay product or support question.",
  inputSchema: z.object({
    query: z
      .string()
      .min(2)
      .max(512)
      .describe("The customer's question or the key terms to search for."),
    locale: z.enum(["en", "fr", "ar"]).optional().describe("Preferred answer language."),
    limit: z.number().int().min(1).max(10).default(5).describe("Maximum passages to return."),
  }),
  outputSchema,
  async execute({ query, locale, limit }) {
    const origin = (process.env.TRUSTPAY_APP_ORIGIN ?? "http://localhost:3000").replace(/\/+$/, "");
    const secret = process.env.HARNESS_INTERNAL_AUTH_SECRET;
    if (!secret) {
      return { ok: false, chunks: [], error: "HARNESS_INTERNAL_AUTH_SECRET is not configured" };
    }
    const body = JSON.stringify({ query, locale, limit });
    const timestamp = String(Date.now());
    const signature = createHmac("sha256", secret)
      .update(`${timestamp}\nPOST\n${KNOWLEDGE_PATH}\n${body}`)
      .digest("base64url");
    try {
      const response = await fetch(origin + KNOWLEDGE_PATH, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-trustpay-harness-timestamp": timestamp,
          "x-trustpay-harness-signature": signature,
        },
        body,
      });
      if (!response.ok) {
        return { ok: false, chunks: [], error: `knowledge search failed: ${response.status}` };
      }
      const json = (await response.json()) as { chunks?: unknown };
      const parsed = outputSchema.safeParse({ ok: true, chunks: json.chunks ?? [] });
      if (!parsed.success) {
        return { ok: false, chunks: [], error: "knowledge search returned an invalid payload" };
      }
      return parsed.data;
    } catch (error) {
      return {
        ok: false,
        chunks: [],
        error: `knowledge search failed: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  },
});
