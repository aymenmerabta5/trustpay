import { z } from "zod";

export const currencyCodeInputSchema = z
  .string()
  .trim()
  .transform((value) => value.toUpperCase())
  .pipe(z.string().regex(/^[A-Z]{3}$/));

export const currencyValueSchema = z.string().regex(/^[A-Z]{3}$/);
export const amountMinorInputSchema = z.number().int().positive();
export const amountMinorValueSchema = z.number().int();
export const idempotencyKeyInputSchema = z.string().trim().min(8).max(128);
export const idInputSchema = z.string().trim().min(1).max(128);
export const paginationInputSchema = z.object({
  limit: z.number().int().min(1).max(100).optional(),
  cursor: z.string().trim().min(1).max(512).optional(),
});

export function pageSchema<T>(itemSchema: z.ZodType<T>) {
  return z.object({ items: z.array(itemSchema), nextCursor: z.string().nullable() });
}

export const moneyInputSchema = z.object({
  amountMinor: amountMinorInputSchema,
  currency: currencyCodeInputSchema,
});

export const moneyDtoSchema = z.object({
  amountMinor: amountMinorValueSchema,
  currency: currencyValueSchema,
});

export const metadataInputSchema = z.record(
  z.string(),
  z.union([z.string(), z.number(), z.boolean(), z.null()]),
);

export const metadataValueSchema = z.record(
  z.string(),
  z.union([z.string(), z.number(), z.boolean(), z.null()]),
);

export const emptyInputSchema = z.object({}).strict();

export const transferDtoSchema = z.object({
  id: z.string(),
  senderUserId: z.string(),
  recipientUserId: z.string(),
  recipientIdentifier: z.string().nullable(),
  currency: currencyValueSchema,
  amountMinor: amountMinorValueSchema,
  feeMinor: amountMinorValueSchema,
  netMinor: amountMinorValueSchema,
  status: z.string(),
  note: z.string().nullable(),
  idempotencyKey: z.string(),
  ledgerTransactionId: z.string().nullable(),
  riskDecision: z.string().nullable(),
  createdAt: z.iso.datetime(),
  completedAt: z.iso.datetime().nullable(),
  // Additive (A04): set when a step-up challenge is required / funds held.
  challengeRequired: z.boolean().optional(),
  holdId: z.string().nullable().optional(),
});

export const sendTransferInputSchema = z.object({
  recipientIdentifier: z.string().trim().min(3).max(255),
  amountMinor: amountMinorInputSchema,
  currency: currencyCodeInputSchema,
  note: z.string().trim().max(500).optional(),
  idempotencyKey: idempotencyKeyInputSchema,
  // Additive (A04): cross-currency send (FX fee applies) / escrow hold.
  recipientCurrency: currencyCodeInputSchema.optional(),
  escrowHold: z.boolean().optional(),
  stepUpCompleted: z.boolean().optional(),
});
export const sendTransferOutputSchema = transferDtoSchema;
export const getTransferInputSchema = z.object({ transferId: idInputSchema });
export const getTransferOutputSchema = transferDtoSchema;
export const listTransfersInputSchema = paginationInputSchema.extend({
  direction: z.enum(["sent", "received", "all"]).optional(),
  currency: currencyCodeInputSchema.optional(),
  status: z.string().trim().min(1).max(64).optional(),
});
export const listTransfersOutputSchema = pageSchema(transferDtoSchema);
export const cancelTransferInputSchema = z.object({ transferId: idInputSchema });
export const cancelTransferOutputSchema = transferDtoSchema;
// Additive (A04): recipient confirms receipt of an escrow-held transfer.
export const confirmTransferInputSchema = z.object({ transferId: idInputSchema });
export const confirmTransferOutputSchema = transferDtoSchema;

export const paymentRequestDtoSchema = z.object({
  id: z.string(),
  requesterUserId: z.string(),
  payerUserId: z.string().nullable(),
  payerIdentifier: z.string().nullable(),
  currency: currencyValueSchema,
  amountMinor: amountMinorValueSchema,
  feeMinor: amountMinorValueSchema,
  note: z.string().nullable(),
  status: z.string(),
  expiresAt: z.iso.datetime().nullable(),
  paidTransferId: z.string().nullable(),
  createdAt: z.iso.datetime(),
  // Additive (A04): shareable link token (the request id; see service docs).
  token: z.string().optional(),
});

export const createPaymentRequestInputSchema = z.object({
  payerIdentifier: z.string().trim().min(3).max(255).optional(),
  amountMinor: amountMinorInputSchema,
  currency: currencyCodeInputSchema,
  note: z.string().trim().max(500).optional(),
  expiresAt: z.iso.datetime().optional(),
  idempotencyKey: idempotencyKeyInputSchema.optional(),
});
export const createPaymentRequestOutputSchema = paymentRequestDtoSchema;
export const listPaymentRequestsInputSchema = paginationInputSchema.extend({
  role: z.enum(["requester", "payer", "all"]).optional(),
  status: z.string().trim().min(1).max(64).optional(),
});
export const listPaymentRequestsOutputSchema = pageSchema(paymentRequestDtoSchema);
export const getPaymentRequestInputSchema = z.object({ requestId: idInputSchema });
export const getPaymentRequestOutputSchema = paymentRequestDtoSchema;
export const payPaymentRequestInputSchema = z.object({
  requestId: idInputSchema,
  idempotencyKey: idempotencyKeyInputSchema,
  // Additive (A04): caller completed the step-up challenge for this payment.
  stepUpCompleted: z.boolean().optional(),
});
export const payPaymentRequestOutputSchema = z.object({
  request: paymentRequestDtoSchema,
  transferId: z.string(),
});
export const declinePaymentRequestInputSchema = z.object({
  requestId: idInputSchema,
  reason: z.string().trim().max(500).optional(),
});
export const declinePaymentRequestOutputSchema = paymentRequestDtoSchema;
export const cancelPaymentRequestInputSchema = z.object({ requestId: idInputSchema });
export const cancelPaymentRequestOutputSchema = paymentRequestDtoSchema;
