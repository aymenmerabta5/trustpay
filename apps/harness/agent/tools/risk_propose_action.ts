import { defineTool } from "eve/tools";
import { z } from "zod";
import { callRiskTool } from "../lib/risk-gateway";

/**
 * Record a proposed risk action through the control plane's tool gateway.
 *
 * The gateway checks the tier/action allowlist and stores the proposal with
 * status `proposed`; a human approves or denies it in Mission Control and a
 * separate executor performs it. This tool never executes anything.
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
    "Record one proposed risk action (for example release_hold, assign_case, escalate_case, close_case) against a target so a human can approve or deny it in Mission Control. Only actions the gateway allowlists are accepted, and the proposal is stored with status 'proposed'. It never executes the action, never approves it, and never mutates the target.",
  inputSchema: z.object({
    actionType: z
      .string()
      .min(1)
      .max(64)
      .describe("Allowlisted action name, e.g. release_hold or escalate_case."),
    targetType: z
      .string()
      .min(1)
      .max(64)
      .describe("Kind of target, e.g. wallet_hold, queue_item, fraud_case."),
    targetId: z.string().min(1).max(256).describe("Target identifier the action would apply to."),
    payload: z
      .record(z.string().max(128), z.unknown())
      .refine((value) => Object.keys(value).length <= 50, {
        message: "At most 50 keys are allowed",
      })
      .describe("Plain JSON object with action-specific fields; at most 50 keys."),
    rationale: z
      .string()
      .min(1)
      .max(2000)
      .describe("Why this action is justified, citing evidence and layer ids."),
  }),
  outputSchema,
  async execute(input, ctx) {
    const result = await callRiskTool({
      tool: "risk_propose_action",
      input,
      harnessSessionId: ctx.session.id,
      callId: ctx.callId,
    });
    return result.ok
      ? { ok: true, data: result.data }
      : { ok: false, error: { code: result.code, message: result.error } };
  },
});
