import { z } from "zod";
import type { RiskControlTranslate } from "./translations";

/**
 * Form schemas for the Mission Control workflows. Messages are passed through
 * the feature translator, mirroring the risk-admin schemas; the transport
 * contract still validates every payload again on the server.
 */

export const RISK_SWEEP_ENTITY_TYPES = ["device", "merchant", "beneficiary", "payer"] as const;
export const RISK_SWEEP_QUEUE_STATUSES = [
  "pending",
  "in_review",
  "decided",
  "escalated",
  "expired",
] as const;

function reasonText(
  translate: RiskControlTranslate,
  minLength: number,
  maxLength: number,
): z.ZodString {
  return z
    .string()
    .trim()
    .min(
      minLength,
      minLength === 1
        ? translate("validation.reasonRequired")
        : translate("validation.reasonLength", { min: minLength, max: maxLength }),
    )
    .max(maxLength, translate("validation.reasonLength", { min: minLength, max: maxLength }));
}

function wholeNumberString(translate: RiskControlTranslate): z.ZodString {
  return z.string().trim().regex(/^\d+$/, translate("validation.wholeNumber"));
}

function isoInstantString(translate: RiskControlTranslate): z.ZodString {
  return z
    .string()
    .trim()
    .min(1, translate("validation.isoDateTime"))
    .refine((value) => !Number.isNaN(Date.parse(value)), translate("validation.isoDateTime"));
}

/** Kill switches, concurrency/budget limits and the mandatory audit reason. */
export function controlStateFormSchema(translate: RiskControlTranslate) {
  return z.object({
    agentsEnabled: z.boolean(),
    tier2Enabled: z.boolean(),
    tier3Enabled: z.boolean(),
    actionsEnabled: z.boolean(),
    autoDispatchEnabled: z.boolean(),
    maxConcurrentRuns: wholeNumberString(translate),
    maxRunsPerHour: wholeNumberString(translate),
    dailyBudgetMinor: wholeNumberString(translate),
    reason: reasonText(translate, 1, 2000),
  });
}

export type ControlStateFormValues = z.infer<ReturnType<typeof controlStateFormSchema>>;

/** Cancelling a run always records why. */
export function cancelRunFormSchema(translate: RiskControlTranslate) {
  return z.object({
    reason: reasonText(translate, 3, 500),
  });
}

export type CancelRunFormValues = z.infer<ReturnType<typeof cancelRunFormSchema>>;

const sweepEntityTypeSchema = z.union([z.literal(""), z.enum(RISK_SWEEP_ENTITY_TYPES)]);
const sweepQueueStatusSchema = z.union([z.literal(""), z.enum(RISK_SWEEP_QUEUE_STATUSES)]);

/**
 * Tier 3 scope: an ISO window, optional entity/status filters (empty string
 * means "all") and the operator's reason.
 */
export function tier3SweepFormSchema(translate: RiskControlTranslate) {
  return z
    .object({
      windowStart: isoInstantString(translate),
      windowEnd: isoInstantString(translate),
      entityType: sweepEntityTypeSchema,
      status: sweepQueueStatusSchema,
      reason: reasonText(translate, 3, 500),
    })
    .refine((value) => Date.parse(value.windowStart) < Date.parse(value.windowEnd), {
      message: translate("validation.windowOrder"),
      path: ["windowEnd"],
    });
}

export type Tier3SweepFormValues = z.infer<ReturnType<typeof tier3SweepFormSchema>>;

/** Shared reason field for approve / deny / revoke. */
export function actionDecisionFormSchema(translate: RiskControlTranslate) {
  return z.object({
    reason: reasonText(translate, 3, 500),
  });
}

export type ActionDecisionFormValues = z.infer<ReturnType<typeof actionDecisionFormSchema>>;

export const ANALYST_DISPOSITIONS = ["confirmed_fraud", "legitimate", "escalated"] as const;

/**
 * Analyst disposition for one case: the outcome plus optional comma-separated
 * reason codes and a note. The transport re-validates every field.
 */
export function caseDispositionFormSchema() {
  return z.object({
    disposition: z.enum(ANALYST_DISPOSITIONS),
    reasonCodes: z.string().trim().max(400),
    notes: z.string().trim().max(2000),
  });
}

export type CaseDispositionFormValues = z.infer<ReturnType<typeof caseDispositionFormSchema>>;
