import { z } from "zod";
import type { AdminNativeTranslate } from "@/features/admin-users/messages";

/** Validation schemas for the QR detector and analyst queue forms. */

export const analystDispositionSchema = z.enum(["confirmed_fraud", "legitimate", "escalated"]);

export function analystDispositionFormSchema() {
  return z.object({
    disposition: analystDispositionSchema,
    reasonCodes: z.string().trim().max(300),
    notes: z.string().trim().max(2000),
    simulated: z.boolean(),
  });
}
export type AnalystDispositionFormValues = z.infer<ReturnType<typeof analystDispositionFormSchema>>;

function wholeNumberField(t: AdminNativeTranslate) {
  return z.string().trim().regex(/^\d+$/, t("scorer.invalidNumber"));
}

export function qrPaymentFormSchema(t: AdminNativeTranslate) {
  return z.object({
    channel: z.enum(["tpe", "internet", "mobile", "p2p"]),
    amountDzd: z
      .string()
      .trim()
      .regex(/^\d+(\.\d{1,2})?$/, t("scorer.invalidAmount")),
    merchantWilaya: z.string().trim().min(1, t("scorer.required")),
    payerHomeWilaya: z.string().trim().min(1, t("scorer.required")),
    ipWilaya: z.string().trim().min(1, t("scorer.required")),
    deviceOs: z.enum(["android", "ios", "feature_phone"]),
    deviceAgeDays: wholeNumberField(t),
    failedPins1h: wholeNumberField(t),
    payerTxnCount1h: wholeNumberField(t),
    deviceTxnCount1h: wholeNumberField(t),
    merchantTxnCount1h: wholeNumberField(t),
    qrPayload: z.string().trim().max(1024).optional(),
    qrSource: z.enum(["camera", "gallery", "url"]).optional(),
  });
}
export type QrPaymentFormValues = z.infer<ReturnType<typeof qrPaymentFormSchema>>;
