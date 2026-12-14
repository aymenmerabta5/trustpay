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

export const userProfileDtoSchema = z.object({
  userId: z.string(),
  username: z.string().nullable(),
  displayName: z.string().nullable(),
  phone: z.string().nullable(),
  locale: z.string(),
  kycStatus: z.string(),
  kycLevel: z.string(),
  // Additive (A02): owned storage object id backing `users.image`.
  avatarStorageObjectId: z.string().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export const publicProfileDtoSchema = z.object({
  userId: z.string(),
  username: z.string().nullable(),
  displayName: z.string().nullable(),
  // Additive (A02).
  avatarStorageObjectId: z.string().nullable(),
});

export const kycDocumentDtoSchema = z.object({
  id: z.string(),
  documentType: z.string(),
  status: z.string(),
  fileName: z.string(),
  mimeType: z.string(),
  storageObjectId: z.string().nullable(),
  reviewNote: z.string().nullable(),
  createdAt: z.iso.datetime(),
});

export const kycStatusDtoSchema = z.object({
  kycStatus: z.string(),
  kycLevel: z.string(),
  documents: z.array(kycDocumentDtoSchema),
});

export const getMyProfileInputSchema = emptyInputSchema;
export const getMyProfileOutputSchema = userProfileDtoSchema;
export const updateMyProfileInputSchema = z.object({
  displayName: z.string().trim().min(1).max(160).optional(),
  phone: z.string().trim().min(6).max(32).optional(),
  locale: z.enum(["en", "fr", "ar"]).optional(),
  // Additive (A02): owned storage object id for the avatar; null clears it.
  avatarStorageObjectId: z.string().trim().min(1).max(256).nullable().optional(),
});
export const updateMyProfileOutputSchema = userProfileDtoSchema;
export const getProfileByUsernameInputSchema = z.object({
  username: z.string().trim().min(3).max(32),
});
export const getProfileByUsernameOutputSchema = publicProfileDtoSchema;
export const checkUsernameInputSchema = z.object({
  username: z.string().trim().min(3).max(32),
});
export const checkUsernameOutputSchema = z.object({ username: z.string(), available: z.boolean() });
export const setUsernameInputSchema = z.object({
  username: z.string().trim().min(3).max(32),
});
export const setUsernameOutputSchema = userProfileDtoSchema;
export const getKycStatusInputSchema = emptyInputSchema;
export const getKycStatusOutputSchema = kycStatusDtoSchema;
export const submitKycDocumentInputSchema = z.object({
  documentType: z.enum(["passport", "id_card", "drivers_license", "selfie", "proof_of_address"]),
  fileName: z.string().trim().min(1).max(255),
  mimeType: z.string().trim().min(1).max(128),
  storageObjectId: z.string().trim().min(1).max(256).optional(),
});
export const submitKycDocumentOutputSchema = kycDocumentDtoSchema;
export const listKycDocumentsInputSchema = paginationInputSchema;
export const listKycDocumentsOutputSchema = pageSchema(kycDocumentDtoSchema);

export const contactDtoSchema = z.object({
  id: z.string(),
  contactUserId: z.string().nullable(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  label: z.string(),
  isTrusted: z.boolean(),
  // Additive (A02): derived from the reserved blocked label encoding.
  isBlocked: z.boolean(),
  createdAt: z.iso.datetime(),
});

export const listContactsInputSchema = paginationInputSchema.extend({
  trustedOnly: z.boolean().optional(),
});
export const listContactsOutputSchema = pageSchema(contactDtoSchema);
export const createContactInputSchema = z.object({
  identifier: z.string().trim().min(3).max(255),
  label: z.string().trim().max(120).optional(),
  isTrusted: z.boolean().optional(),
});
export const createContactOutputSchema = contactDtoSchema;
export const updateContactInputSchema = z.object({
  contactId: idInputSchema,
  label: z.string().trim().max(120).optional(),
  isTrusted: z.boolean().optional(),
});
export const updateContactOutputSchema = contactDtoSchema;
export const removeContactInputSchema = z.object({ contactId: idInputSchema });
export const removeContactOutputSchema = z.object({ removed: z.boolean() });

// ---------------------------------------------------------------------------
// Additive A02 schemas (announced in handoff; frozen shapes above unchanged)
// ---------------------------------------------------------------------------

export const blockContactInputSchema = z.object({ contactUserId: idInputSchema });
export const blockContactOutputSchema = contactDtoSchema;
export const unblockContactInputSchema = z.object({ contactUserId: idInputSchema });
export const unblockContactOutputSchema = contactDtoSchema;
export const listRecentContactsInputSchema = z.object({
  limit: z.number().int().min(1).max(100).optional(),
});
export const listRecentContactsOutputSchema = pageSchema(contactDtoSchema);

export const adminKycDocumentDtoSchema = kycDocumentDtoSchema.extend({
  userId: z.string(),
  username: z.string().nullable(),
});
export const listPendingKycDocumentsInputSchema = paginationInputSchema;
export const listPendingKycDocumentsOutputSchema = pageSchema(adminKycDocumentDtoSchema);
export const approveKycDocumentInputSchema = z.object({ documentId: idInputSchema });
export const approveKycDocumentOutputSchema = kycDocumentDtoSchema;
export const rejectKycDocumentInputSchema = z.object({
  documentId: idInputSchema,
  reviewNote: z.string().trim().max(500).optional(),
});
export const rejectKycDocumentOutputSchema = kycDocumentDtoSchema;

export const securitySessionDtoSchema = z.object({
  id: z.string(),
  createdAt: z.iso.datetime(),
  authenticatedAt: z.iso.datetime(),
  expiresAt: z.iso.datetime(),
  ipAddress: z.string().nullable(),
  userAgent: z.string().nullable(),
  isCurrent: z.boolean(),
});
export const getSecurityCenterInputSchema = emptyInputSchema;
export const getSecurityCenterOutputSchema = z.object({
  twoFactorEnabled: z.boolean(),
  sessions: z.array(securitySessionDtoSchema),
});
