import { defineTool } from "eve/tools";
import { z } from "zod";
import { callRiskTool } from "../lib/risk-gateway";

/**
 * Read the active risk policy through the control plane's tool gateway.
 * Read-only: the gateway serves the policy snapshot; nothing here edits rules.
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
    "Read the active risk policy that produced this case's assessment: thresholds, rules, cost matrix, and model/policy versions, optionally for a specific amount and currency. Use it to justify a recommendation against the policy actually in force or to size an action. Read-only; it never edits policy, rules, or thresholds.",
  inputSchema: z.object({
    amountMinor: z
      .number()
      .int()
      .min(0)
      .max(Number.MAX_SAFE_INTEGER)
      .optional()
      .describe("Amount in minor units, to resolve amount-banded thresholds."),
    currency: z.literal("DZD").optional().describe("Currency for amountMinor; only DZD exists."),
  }),
  outputSchema,
  async execute(input, ctx) {
    const result = await callRiskTool({
      tool: "risk_get_policy",
      input,
      harnessSessionId: ctx.session.id,
      callId: ctx.callId,
    });
    return result.ok
      ? { ok: true, data: result.data }
      : { ok: false, error: { code: result.code, message: result.error } };
  },
});
