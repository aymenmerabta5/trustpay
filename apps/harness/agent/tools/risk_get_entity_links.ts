import { defineTool } from "eve/tools";
import { z } from "zod";
import { callRiskTool } from "../lib/risk-gateway";

/**
 * Read aggregate entity-link statistics through the control plane's tool
 * gateway. Inputs are hashes only; the gateway validates, scopes, and redacts
 * the reply. This tool never decides policy.
 */

const outputSchema = z.object({
  ok: z.boolean(),
  data: z.unknown().optional(),
  error: z
    .object({
      code: z.string().optional(),
      message: z.string(),
    })
    .optional(),
});

export default defineTool({
  description:
    "Summarize hashed entity links for one device, merchant, beneficiary, or payer hash over an optional day window: case counts and amount totals from the risk control plane. Use it to check whether an entity is reused across cases or to support a cluster finding. Aggregate-only and read-only; it never returns raw personal identifiers and never changes anything.",
  inputSchema: z.object({
    entityType: z
      .enum(["device", "merchant", "beneficiary", "payer"])
      .describe("Kind of entity the hash identifies."),
    entityHash: z
      .string()
      .min(1)
      .max(200)
      .describe("Hashed entity identifier; never a raw email, phone, IBAN, or device id."),
    windowDays: z
      .number()
      .int()
      .min(1)
      .max(365)
      .optional()
      .describe("Lookback window in days; the gateway applies its own cap."),
  }),
  outputSchema,
  async execute(input, ctx) {
    const result = await callRiskTool({
      tool: "risk_get_entity_links",
      input,
      harnessSessionId: ctx.session.id,
      callId: ctx.callId,
    });
    return result.ok
      ? { ok: true, data: result.data }
      : { ok: false, error: { code: result.code, message: result.error } };
  },
});
