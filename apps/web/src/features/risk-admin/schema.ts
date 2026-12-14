import { z } from "zod";
import type { RiskTranslate } from "./translations";
import type { BlacklistKind, ReviewDecision, RiskDecision } from "./types";

export const riskDecisionSchema = z.enum(["allow", "challenge", "hold", "block"]);
export const reviewDecisionSchema = z.enum(["allow", "block", "dismiss"]);
export const blacklistKindSchema = z.enum(["user", "email", "device", "ip"]);

function wholeNumberString(translate: RiskTranslate, min: number | null) {
  const schema = z
    .string()
    .trim()
    .regex(/^-?\d+$/, translate("rules.invalidNumber"));
  if (min === null) return schema;
  return schema.refine(
    (value) => Number.parseInt(value, 10) >= min,
    translate("rules.invalidNumber"),
  );
}

export function reviewRiskEventSchema(translate: RiskTranslate) {
  return z.object({
    decision: reviewDecisionSchema,
    note: z.string().trim().min(1, translate("fraud.noteRequired")).max(2000),
  });
}

export function ruleEditorSchema(translate: RiskTranslate) {
  return z.object({
    action: riskDecisionSchema,
    scoreContribution: wholeNumberString(translate, 0),
    priority: wholeNumberString(translate, null),
    enabled: z.boolean(),
    fields: z.record(z.string(), wholeNumberString(translate, 0)),
  });
}

export function blacklistEntrySchema(translate: RiskTranslate) {
  return z.object({
    kind: blacklistKindSchema,
    value: z.string().trim().min(1, translate("blacklist.valueRequired")).max(320),
  });
}

export function accountLockSchema(translate: RiskTranslate) {
  return z.object({
    userId: z.string().trim().min(1, translate("lock.userIdRequired")).max(128),
    reason: z.string().trim().max(500),
    locked: z.boolean(),
  });
}

export type RuleEditorValues = z.infer<ReturnType<typeof ruleEditorSchema>>;
export type ReviewFormValues = z.infer<ReturnType<typeof reviewRiskEventSchema>>;
export type BlacklistFormValues = z.infer<ReturnType<typeof blacklistEntrySchema>>;
export type AccountLockValues = z.infer<ReturnType<typeof accountLockSchema>>;
export type { BlacklistKind, ReviewDecision, RiskDecision };
