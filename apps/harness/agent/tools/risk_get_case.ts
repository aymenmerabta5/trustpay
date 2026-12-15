import { defineTool } from "eve/tools";
import { z } from "zod";
import { callRiskTool } from "../lib/risk-gateway";

/**
 * Read one risk review case through the control plane's tool gateway.
 *
 * The gateway owns auth, run resolution, tier/tool allowlists, run scope,
 * control state, budgets, redaction, and idempotency. This tool only shapes the
 * request and normalizes the reply; it makes no policy decision.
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
    "Read one TrustPay risk review case by queueId or caseKey: the queue item, Tier 1 assessment, case record, and linked item summaries, already redacted. Use it first in a Tier 2 case investigation, before drawing any conclusion. Read-only: it never changes case state, never executes an action, and never returns unredacted personal data.",
  inputSchema: z
    .object({
      queueId: z
        .string()
        .min(1)
        .max(200)
        .optional()
        .describe("Analyst queue item id, used when the case is not materialized yet."),
      caseKey: z
        .string()
        .min(1)
        .max(200)
        .optional()
        .describe("Stable case key carried by the dispatch address."),
    })
    .refine((value) => (value.queueId === undefined) !== (value.caseKey === undefined), {
      message: "Provide exactly one of queueId or caseKey.",
    }),
  outputSchema,
  async execute(input, ctx) {
    const result = await callRiskTool({
      tool: "risk_get_case",
      input,
      harnessSessionId: ctx.session.id,
      callId: ctx.callId,
    });
    return result.ok
      ? { ok: true, data: result.data }
      : { ok: false, error: { code: result.code, message: result.error } };
  },
});
