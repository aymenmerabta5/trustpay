import { defineTool } from "eve/tools";
import { z } from "zod";
import { callRiskTool } from "../lib/risk-gateway";

/**
 * Create a human review task through the control plane's tool gateway.
 * The task is advisory input for an analyst; it executes no risk action.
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
    "Open a human review task, optionally with specific questions, for this risk run when the evidence is insufficient, conflicting, or the decision needs an analyst's judgment. It only creates the task/approval request; it never executes a risk action and does not pause or complete the run.",
  inputSchema: z.object({
    reason: z
      .string()
      .min(1)
      .max(2000)
      .describe("Why a human is needed, citing what is missing or conflicting."),
    questions: z
      .array(z.string().min(1).max(500))
      .max(20)
      .optional()
      .describe("Concrete questions for the analyst, most important first."),
  }),
  outputSchema,
  async execute(input, ctx) {
    const result = await callRiskTool({
      tool: "risk_request_human",
      input,
      harnessSessionId: ctx.session.id,
      callId: ctx.callId,
    });
    return result.ok
      ? { ok: true, data: result.data }
      : { ok: false, error: { code: result.code, message: result.error } };
  },
});
