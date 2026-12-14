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

export const walletBalanceDtoSchema = z.object({
  walletId: z.string(),
  currency: currencyValueSchema,
  balanceMinor: amountMinorValueSchema,
  heldMinor: amountMinorValueSchema,
  availableMinor: amountMinorValueSchema,
  status: z.string(),
});

export const walletSummaryDtoSchema = z.object({
  wallets: z.array(walletBalanceDtoSchema),
  totalHeldMinorByCurrency: z.array(
    z.object({ currency: currencyValueSchema, heldMinor: amountMinorValueSchema }),
  ),
});

export const bankAccountDtoSchema = z.object({
  id: z.string(),
  label: z.string(),
  accountNumberMasked: z.string(),
  currency: currencyValueSchema,
  status: z.string(),
  isDefault: z.boolean(),
  createdAt: z.iso.datetime(),
});

export const topupDtoSchema = z.object({
  id: z.string(),
  walletId: z.string().nullable(),
  bankAccountId: z.string().nullable(),
  currency: currencyValueSchema,
  amountMinor: amountMinorValueSchema,
  feeMinor: amountMinorValueSchema,
  status: z.string(),
  idempotencyKey: z.string(),
  /** Additive (A03): ledger transaction id once completed. */
  ledgerTransactionId: z.string().nullable(),
  createdAt: z.iso.datetime(),
  completedAt: z.iso.datetime().nullable(),
});

export const withdrawalDtoSchema = z.object({
  id: z.string(),
  walletId: z.string().nullable(),
  bankAccountId: z.string().nullable(),
  currency: currencyValueSchema,
  amountMinor: amountMinorValueSchema,
  feeMinor: amountMinorValueSchema,
  netMinor: amountMinorValueSchema,
  status: z.string(),
  idempotencyKey: z.string(),
  /** Additive (A03): ledger transaction id once completed. */
  ledgerTransactionId: z.string().nullable(),
  createdAt: z.iso.datetime(),
  completedAt: z.iso.datetime().nullable(),
});

export const ledgerHistoryEntryDtoSchema = z.object({
  id: z.string(),
  transactionId: z.string(),
  walletId: z.string(),
  kind: z.string(),
  currency: currencyValueSchema,
  amountMinor: amountMinorValueSchema,
  balanceAfterMinor: amountMinorValueSchema,
  createdAt: z.iso.datetime(),
});

export const getSummaryInputSchema = emptyInputSchema;
export const getSummaryOutputSchema = walletSummaryDtoSchema;
export const listBalancesInputSchema = z.object({ currency: currencyCodeInputSchema.optional() });
export const listBalancesOutputSchema = z.object({ items: z.array(walletBalanceDtoSchema) });
export const listBankAccountsInputSchema = paginationInputSchema;
export const listBankAccountsOutputSchema = pageSchema(bankAccountDtoSchema);
export const addBankAccountInputSchema = z.object({
  label: z.string().trim().min(1).max(120),
  accountNumberMasked: z.string().trim().min(4).max(64),
  currency: currencyCodeInputSchema,
  isDefault: z.boolean().optional(),
});
export const addBankAccountOutputSchema = bankAccountDtoSchema;
export const removeBankAccountInputSchema = z.object({ bankAccountId: idInputSchema });
export const removeBankAccountOutputSchema = z.object({ removed: z.boolean() });
export const createTopupInputSchema = z.object({
  amountMinor: amountMinorInputSchema,
  currency: currencyCodeInputSchema,
  bankAccountId: idInputSchema.optional(),
  idempotencyKey: idempotencyKeyInputSchema,
});
export const createTopupOutputSchema = topupDtoSchema;
export const listTopupsInputSchema = paginationInputSchema.extend({
  currency: currencyCodeInputSchema.optional(),
  status: z.string().trim().min(1).max(64).optional(),
});
export const listTopupsOutputSchema = pageSchema(topupDtoSchema);
export const getTopupInputSchema = z.object({ topupId: idInputSchema });
export const getTopupOutputSchema = topupDtoSchema;
export const createWithdrawalInputSchema = z.object({
  amountMinor: amountMinorInputSchema,
  currency: currencyCodeInputSchema,
  bankAccountId: idInputSchema.optional(),
  idempotencyKey: idempotencyKeyInputSchema,
});
export const createWithdrawalOutputSchema = withdrawalDtoSchema;
export const listWithdrawalsInputSchema = paginationInputSchema.extend({
  currency: currencyCodeInputSchema.optional(),
  status: z.string().trim().min(1).max(64).optional(),
});
export const listWithdrawalsOutputSchema = pageSchema(withdrawalDtoSchema);
export const getWithdrawalInputSchema = z.object({ withdrawalId: idInputSchema });
export const getWithdrawalOutputSchema = withdrawalDtoSchema;
export const listHistoryInputSchema = paginationInputSchema.extend({
  walletId: idInputSchema.optional(),
  currency: currencyCodeInputSchema.optional(),
  kind: z.string().trim().min(1).max(64).optional(),
  /** Additive (A03): ledger postings are final; "completed"/"posted" match. */
  status: z.string().trim().min(1).max(64).optional(),
  /** Additive (A03): inclusive entry-date bounds (ISO datetimes). */
  from: z.iso.datetime().optional(),
  to: z.iso.datetime().optional(),
});
export const listHistoryOutputSchema = pageSchema(ledgerHistoryEntryDtoSchema);

/** Additive (A03): wallet hold read model. */
export const walletHoldDtoSchema = z.object({
  id: z.string(),
  walletId: z.string(),
  currency: currencyValueSchema,
  amountMinor: amountMinorValueSchema,
  status: z.string(),
  reason: z.string(),
  expiresAt: z.iso.datetime().nullable(),
  releasedAt: z.iso.datetime().nullable(),
  capturedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export const listHoldsInputSchema = paginationInputSchema.extend({
  currency: currencyCodeInputSchema.optional(),
  status: z.string().trim().min(1).max(64).optional(),
});
export const listHoldsOutputSchema = pageSchema(walletHoldDtoSchema);

/** Additive (A03): single ledger transaction / receipt data (PDF is A11). */
export const transactionEntryDtoSchema = z.object({
  id: z.string(),
  walletId: z.string(),
  currency: currencyValueSchema,
  amountMinor: amountMinorValueSchema,
  entryKind: z.string(),
  balanceAfterMinor: amountMinorValueSchema,
  isOwn: z.boolean(),
});
export const transactionDetailDtoSchema = z.object({
  transactionId: z.string(),
  kind: z.string(),
  currency: currencyValueSchema,
  createdAt: z.iso.datetime(),
  referenceType: z.string().nullable(),
  referenceId: z.string().nullable(),
  actorUserId: z.string().nullable(),
  ownAmountMinor: amountMinorValueSchema,
  entries: z.array(transactionEntryDtoSchema),
});
export const getTransactionInputSchema = z.object({ transactionId: idInputSchema });
export const getTransactionOutputSchema = transactionDetailDtoSchema;

/** Additive (A12): wallet daily credit/debit totals for the dashboard chart. */
export const walletActivityBucketDtoSchema = z.object({
  date: z.string(),
  inflowMinor: amountMinorValueSchema,
  outflowMinor: amountMinorValueSchema,
  entries: z.number().int(),
});
export const walletActivityKindDtoSchema = z.object({
  kind: z.string(),
  inflowMinor: amountMinorValueSchema,
  outflowMinor: amountMinorValueSchema,
  count: z.number().int(),
});
export const getActivityInputSchema = z.object({
  days: z.number().int().min(7).max(90).optional(),
  currency: currencyCodeInputSchema.optional(),
});
export const getActivityOutputSchema = z.object({
  days: z.number().int(),
  currency: currencyValueSchema.nullable(),
  buckets: z.array(walletActivityBucketDtoSchema),
  byKind: z.array(walletActivityKindDtoSchema),
  totalInflowMinor: amountMinorValueSchema,
  totalOutflowMinor: amountMinorValueSchema,
  entryCount: z.number().int(),
});
