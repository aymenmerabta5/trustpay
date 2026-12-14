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

export const apiKeyDtoSchema = z.object({
  id: z.string(),
  name: z.string(),
  keyPrefix: z.string(),
  scopes: z.array(z.string()),
  status: z.string(),
  lastUsedAt: z.iso.datetime().nullable(),
  expiresAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
});

export const webhookEndpointDtoSchema = z.object({
  id: z.string(),
  url: z.string(),
  description: z.string().nullable(),
  events: z.array(z.string()),
  status: z.string(),
  createdAt: z.iso.datetime(),
});

export const webhookDeliveryDtoSchema = z.object({
  id: z.string(),
  endpointId: z.string(),
  eventType: z.string(),
  status: z.string(),
  attempts: z.number().int(),
  responseCode: z.number().int().nullable(),
  lastError: z.string().nullable(),
  deliveredAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
});

export const listApiKeysInputSchema = paginationInputSchema;
export const listApiKeysOutputSchema = pageSchema(apiKeyDtoSchema);
export const createApiKeyInputSchema = z.object({
  name: z.string().trim().min(1).max(200),
  scopes: z.array(z.string().trim().min(1).max(64)).max(32).optional(),
  expiresAt: z.iso.datetime().optional(),
});
export const createApiKeyOutputSchema = z.object({ apiKey: apiKeyDtoSchema, secret: z.string() });
export const revokeApiKeyInputSchema = z.object({ keyId: idInputSchema });
export const revokeApiKeyOutputSchema = apiKeyDtoSchema;
export const rotateApiKeyInputSchema = z.object({ keyId: idInputSchema });
export const rotateApiKeyOutputSchema = z.object({ apiKey: apiKeyDtoSchema, secret: z.string() });
export const listWebhooksInputSchema = paginationInputSchema;
export const listWebhooksOutputSchema = pageSchema(webhookEndpointDtoSchema);
export const createWebhookInputSchema = z.object({
  url: z.string().trim().url().max(2048),
  description: z.string().trim().max(500).optional(),
  events: z.array(z.string().trim().min(1).max(128)).max(64).optional(),
});
// Additive (A11): the signing secret is returned exactly once at creation.
export const createWebhookOutputSchema = webhookEndpointDtoSchema.extend({
  signingSecret: z.string().optional(),
});
export const updateWebhookInputSchema = z.object({
  endpointId: idInputSchema,
  url: z.string().trim().url().max(2048).optional(),
  description: z.string().trim().max(500).optional(),
  events: z.array(z.string().trim().min(1).max(128)).max(64).optional(),
  status: z.enum(["active", "disabled"]).optional(),
});
export const updateWebhookOutputSchema = webhookEndpointDtoSchema;
export const deleteWebhookInputSchema = z.object({ endpointId: idInputSchema });
export const deleteWebhookOutputSchema = z.object({ deleted: z.boolean() });
export const listWebhookDeliveriesInputSchema = paginationInputSchema.extend({
  endpointId: idInputSchema,
});
export const listWebhookDeliveriesOutputSchema = pageSchema(webhookDeliveryDtoSchema);
export const retryWebhookDeliveryInputSchema = z.object({ deliveryId: idInputSchema });
export const retryWebhookDeliveryOutputSchema = webhookDeliveryDtoSchema;

export const statementSummaryDtoSchema = z.object({
  id: z.string(),
  currency: currencyValueSchema,
  periodStart: z.iso.datetime(),
  periodEnd: z.iso.datetime(),
  openingMinor: amountMinorValueSchema,
  closingMinor: amountMinorValueSchema,
  entryCount: z.number().int(),
});

export const statementLineDtoSchema = z.object({
  id: z.string(),
  createdAt: z.iso.datetime(),
  kind: z.string(),
  amountMinor: amountMinorValueSchema,
  balanceAfterMinor: amountMinorValueSchema,
  referenceType: z.string().nullable(),
});

export const statementDetailDtoSchema = z.object({
  id: z.string(),
  walletId: z.string(),
  currency: currencyValueSchema,
  from: z.iso.datetime(),
  to: z.iso.datetime(),
  openingMinor: amountMinorValueSchema,
  closingMinor: amountMinorValueSchema,
  totalsMinor: z.object({
    inMinor: amountMinorValueSchema,
    outMinor: amountMinorValueSchema,
  }),
  lines: z.array(statementLineDtoSchema),
});

export const listStatementsInputSchema = paginationInputSchema.extend({
  currency: currencyCodeInputSchema.optional(),
  year: z.number().int().min(2000).max(2100).optional(),
  month: z.number().int().min(1).max(12).optional(),
});
export const listStatementsOutputSchema = pageSchema(statementSummaryDtoSchema);
export const getStatementInputSchema = z.object({
  statementId: idInputSchema,
  from: z.iso.datetime().optional(),
  to: z.iso.datetime().optional(),
});
export const getStatementOutputSchema = statementDetailDtoSchema;
export const exportStatementInputSchema = z.object({
  currency: currencyCodeInputSchema,
  from: z.iso.datetime(),
  to: z.iso.datetime(),
  format: z.enum(["csv", "json"]),
});
export const exportStatementOutputSchema = z.object({
  format: z.enum(["csv", "json"]),
  content: z.string(),
});

// Additive (A11): receipt data for one completed payment (ledger transaction).
export const getReceiptInputSchema = z.object({ paymentId: idInputSchema });
export const paymentReceiptLineDtoSchema = z.object({
  walletId: z.string(),
  amountMinor: amountMinorValueSchema,
  balanceAfterMinor: amountMinorValueSchema,
  kind: z.string(),
  sequence: z.number().int(),
});
export const paymentReceiptDtoSchema = z.object({
  paymentId: z.string(),
  kind: z.string(),
  currency: currencyValueSchema,
  createdAt: z.iso.datetime(),
  referenceType: z.string().nullable(),
  referenceId: z.string().nullable(),
  lines: z.array(paymentReceiptLineDtoSchema),
});
export const getReceiptOutputSchema = paymentReceiptDtoSchema;
