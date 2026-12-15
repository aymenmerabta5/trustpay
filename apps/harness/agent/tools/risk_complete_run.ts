import { defineTool } from "eve/tools";
import { z } from "zod";
import { callRiskTool } from "../lib/risk-gateway";

/**
 * Complete the active risk run through the control plane's tool gateway.
 *
 * The gateway validates the outcome against the run tier's schema, stores it,
 * marks the run completed, and emits the event. Exactly one call per run; a
 * duplicate is rejected or replayed by the gateway, never re-executed.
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
    "Finish this risk run by validating and storing exactly one structured outcome: CaseRecommendation for a Tier 2 case investigation or PortfolioReport for a Tier 3 portfolio sweep. Call it exactly once, after all evidence work and proposals. It never executes proposed actions; it only records the outcome and marks the run completed.",
  inputSchema: z.object({
    summary: z
      .string()
      .min(1)
      .max(4000)
      .describe("Short human-readable summary of the recommendation or report."),
    outcomeSchemaVersion: z
      .number()
      .int()
      .min(1)
      .max(100)
      .describe("Version of the outcome schema; use 1 for the current schemas."),
    outcome: z
      .record(z.string().max(128), z.unknown())
      .refine((value) => Object.keys(value).length <= 100, {
        message: "At most 100 keys are allowed",
      })
      .refine((value) => JSON.stringify(value).length <= 32_000, {
        message: "outcome is too large",
      })
      .describe(
        "The structured outcome object (CaseRecommendation or PortfolioReport); the gateway validates it strictly and rejects unknown fields.",
      ),
  }),
  outputSchema,
  async execute(input, ctx) {
    const result = await callRiskTool({
      tool: "risk_complete_run",
      input,
      harnessSessionId: ctx.session.id,
      callId: ctx.callId,
    });
    return result.ok
      ? { ok: true, data: result.data }
      : { ok: false, error: { code: result.code, message: result.error } };
  },
});
