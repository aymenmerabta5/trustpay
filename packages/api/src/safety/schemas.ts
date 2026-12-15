import { z } from "zod";

export const emptyInputSchema = z.object({}).strict();

export const currencyInputSchema = z
  .string()
  .trim()
  .transform((value) => value.toUpperCase())
  .pipe(z.string().regex(/^[A-Z]{3}$/))
  .optional();

export const dailyLimitStatusSchema = z.object({
  currency: z.string(),
  limitMinor: z.number().int().nonnegative(),
  spentMinor: z.number().int().nonnegative(),
  remainingMinor: z.number().int().nonnegative(),
  exhausted: z.boolean(),
  windowStart: z.iso.datetime(),
  source: z.enum(["kyc-tier", "server-override"]),
});

export const safetyOverviewSchema = z.object({
  frozen: z.boolean(),
  freezeReason: z.string().nullable(),
  kycLevel: z.string(),
  dailyLimit: dailyLimitStatusSchema,
  trustedMerchantCount: z.number().int().nonnegative(),
});

export const checkPaymentInputSchema = z.object({
  amountMinor: z.number().int().positive(),
  currency: currencyInputSchema,
});

export const trustedMerchantSchema = z.object({
  merchantId: z.string(),
  businessName: z.string(),
  slug: z.string(),
  ownerUserId: z.string(),
  trustedAt: z.iso.datetime(),
});

export const setMerchantTrustedInputSchema = z.object({
  merchantId: z.string().trim().min(1).max(128),
  trusted: z.boolean(),
});
export const setMerchantTrustedOutputSchema = z.object({
  merchantId: z.string(),
  trusted: z.boolean(),
});

export const freezeAccountInputSchema = z.object({
  reason: z.string().trim().max(200).optional(),
});
export const freezeAccountOutputSchema = z.object({
  frozen: z.boolean(),
  reason: z.string(),
});

export const reportFraudInputSchema = z.object({
  txnId: z.string().trim().min(1).max(128).optional(),
  checkoutSessionId: z.string().trim().min(1).max(128).optional(),
  merchantId: z.string().trim().min(1).max(128).optional(),
  reasonCodes: z.array(z.string().trim().min(1).max(64)).max(12).optional(),
  details: z.string().trim().max(2000).optional(),
  receiptReference: z.string().trim().max(64).optional(),
});
export const reportFraudOutputSchema = z.object({
  queueId: z.string(),
  reference: z.string(),
  status: z.string(),
});

export const customerFraudReportSchema = z.object({
  reference: z.string(),
  status: z.string(),
  disposition: z.string().nullable(),
  decision: z.string(),
  flaggedAt: z.iso.datetime(),
});

export const verifyReceiptInputSchema = z.object({
  reference: z.string().trim().min(1).max(64),
});
export const receiptVerificationSchema = z.object({
  verified: z.boolean(),
  reference: z.string(),
  merchantName: z.string().optional(),
  amountMinor: z.number().int().optional(),
  currency: z.string().optional(),
  status: z.string().optional(),
  paidAt: z.iso.datetime().nullable().optional(),
});

export const listAnalystCasesInputSchema = z.object({
  limit: z.number().int().min(1).max(100).optional(),
  cursor: z.string().trim().max(128).optional(),
  status: z.string().trim().max(32).optional(),
});
export const analystCasePageSchema = z.object({
  items: z.array(z.record(z.string(), z.unknown())),
  nextCursor: z.string().nullable(),
});
export const analystCaseInputSchema = z.object({ queueId: z.string().trim().min(1).max(128) });
export const analystCaseSchema = z.record(z.string(), z.unknown());

export const listLegalHoldsInputSchema = emptyInputSchema;
export const legalHoldSchema = z.object({
  id: z.string(),
  subjectUserId: z.string(),
  reason: z.string(),
  reference: z.string().nullable(),
  createdAt: z.iso.datetime(),
  expiresAt: z.iso.datetime().nullable(),
  active: z.boolean(),
});

export const runRetentionSweepInputSchema = z.object({
  dryRun: z.boolean().optional(),
});
export const retentionSweepResultSchema = z.object({
  dryRun: z.boolean(),
  scanned: z.number().int().nonnegative(),
  anonymised: z.number().int().nonnegative(),
  keptByHold: z.number().int().nonnegative(),
  keptWithinWindow: z.number().int().nonnegative(),
  categories: z.record(
    z.string(),
    z.object({
      scanned: z.number().int().nonnegative(),
      anonymised: z.number().int().nonnegative(),
      held: z.number().int().nonnegative(),
    }),
  ),
});

export const createLegalHoldInputSchema = z.object({
  subjectUserId: z.string().trim().min(1).max(128),
  reason: z.string().trim().min(1).max(200),
  reference: z.string().trim().max(128).optional(),
  expiresAt: z.iso.datetime().optional(),
});
export const createLegalHoldOutputSchema = z.object({
  holdId: z.string(),
  subjectUserId: z.string(),
  expiresAt: z.iso.datetime().nullable(),
});
export const releaseLegalHoldInputSchema = z.object({
  holdId: z.string().trim().min(1).max(128),
  subjectUserId: z.string().trim().min(1).max(128),
});
export const releaseLegalHoldOutputSchema = z.object({ released: z.boolean() });
