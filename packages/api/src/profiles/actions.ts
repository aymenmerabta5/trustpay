import { ORPCError } from "@orpc/server";
import {
  createProfilesService,
  type ContactRecord,
  type KycDocumentRecord,
  type ProfilesServicePort,
  type PublicProfileRecord,
  type UserProfileRecord,
} from "@repo/services/profiles";
import { createServiceORPCError } from "../utils/service-error";
import type { ProfilesTransportContext } from "./context";

const profileErrorCodeMap = {
  PROFILE_UNAUTHENTICATED: "UNAUTHORIZED",
  PROFILE_NOT_FOUND: "NOT_FOUND",
  PROFILE_USER_NOT_FOUND: "NOT_FOUND",
  PROFILE_CONTACT_NOT_FOUND: "NOT_FOUND",
  PROFILE_USERNAME_INVALID: "BAD_REQUEST",
  PROFILE_USERNAME_RESERVED: "BAD_REQUEST",
  PROFILE_USERNAME_TAKEN: "CONFLICT",
  PROFILE_KYC_INVALID_TRANSITION: "CONFLICT",
  PROFILE_KYC_ALREADY_VERIFIED: "CONFLICT",
  PROFILE_KYC_DOCUMENT_INVALID: "BAD_REQUEST",
  PROFILE_CONTACT_INVALID: "BAD_REQUEST",
  PROFILE_CONTACT_SELF: "CONFLICT",
  PROFILE_CONTACT_EXISTS: "CONFLICT",
  PROFILE_CONTACT_BLOCKED: "CONFLICT",
  PROFILE_STORAGE_OBJECT_INVALID: "BAD_REQUEST",
  PROFILE_INVALID_INPUT: "BAD_REQUEST",
  PROFILE_PERSISTENCE_FAILED: "INTERNAL_SERVER_ERROR",
} as const;

async function invokeProfile<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    return createServiceORPCError(error, {
      codeMap: profileErrorCodeMap,
      fallbackMessage: "The profile operation failed",
    });
  }
}

/** Object-level authz mirroring `requireUser` in `../context.ts`. */
function requirePaymentsUser(context: ProfilesTransportContext): string {
  const userId = context.user?.id ?? context.paymentsActor?.userId;
  if (!userId) {
    throw new ORPCError("UNAUTHORIZED", { message: "Authentication is required" });
  }
  if (context.user?.banned) {
    throw new ORPCError("FORBIDDEN", { message: "The operation is not permitted" });
  }
  return userId;
}

/** Object-level authz mirroring `requireAdmin` in `../context.ts`. */
function requirePaymentsAdmin(context: ProfilesTransportContext): string {
  const userId = requirePaymentsUser(context);
  const role = context.user?.role ?? context.paymentsActor?.role ?? null;
  if (role !== "admin" && role !== "superAdmin") {
    throw new ORPCError("FORBIDDEN", { message: "The operation is not permitted" });
  }
  return userId;
}

function profileDto(record: UserProfileRecord) {
  return {
    userId: record.userId,
    username: record.username,
    displayName: record.displayName,
    phone: record.phone,
    locale: record.locale,
    kycStatus: record.kycStatus,
    kycLevel: record.kycLevel,
    avatarStorageObjectId: record.avatarStorageObjectId,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

function publicProfileDto(record: PublicProfileRecord) {
  return {
    userId: record.userId,
    username: record.username,
    displayName: record.displayName,
    avatarStorageObjectId: record.avatarStorageObjectId,
  };
}

function documentDto(record: KycDocumentRecord) {
  return {
    id: record.id,
    documentType: record.documentType,
    status: record.status,
    fileName: record.fileName,
    mimeType: record.mimeType,
    storageObjectId: record.storageObjectId,
    reviewNote: record.reviewNote,
    createdAt: record.createdAt.toISOString(),
  };
}

function contactDto(record: ContactRecord) {
  return {
    id: record.id,
    contactUserId: record.contactUserId,
    email: record.email,
    phone: record.phone,
    label: record.label,
    isTrusted: record.isTrusted,
    isBlocked: record.isBlocked,
    createdAt: record.createdAt.toISOString(),
  };
}

type Call<TContext, TInput> = { context: TContext; input: TInput };

let sharedService: ProfilesServicePort | null = null;
function defaultService(): ProfilesServicePort {
  sharedService ??= createProfilesService();
  return sharedService;
}

export function createProfilesActions<TContext extends ProfilesTransportContext>(
  service: ProfilesServicePort = defaultService(),
) {
  return {
    getMyProfile: async ({ context }: Call<TContext, Record<string, never>>) =>
      await invokeProfile(async () => profileDto(await service.getMyProfile(requirePaymentsUser(context)))),
    updateMyProfile: async ({
      context,
      input,
    }: Call<
      TContext,
      {
        displayName?: string;
        phone?: string;
        locale?: "en" | "fr" | "ar";
        avatarStorageObjectId?: string | null;
      }
    >) =>
      await invokeProfile(async () =>
        profileDto(await service.updateMyProfile(requirePaymentsUser(context), input)),
      ),
    getProfileByUsername: async ({ context, input }: Call<TContext, { username: string }>) =>
      await invokeProfile(async () => {
        requirePaymentsUser(context);
        return publicProfileDto(await service.getPublicProfileByUsername(input.username));
      }),
    checkUsername: async ({ context, input }: Call<TContext, { username: string }>) =>
      await invokeProfile(async () => {
        requirePaymentsUser(context);
        return await service.checkUsername(input.username);
      }),
    setUsername: async ({ context, input }: Call<TContext, { username: string }>) =>
      await invokeProfile(async () =>
        profileDto(await service.setUsername(requirePaymentsUser(context), input.username)),
      ),
    getKycStatus: async ({ context }: Call<TContext, Record<string, never>>) =>
      await invokeProfile(async () => {
        const snapshot = await service.getKycStatusSnapshot(requirePaymentsUser(context));
        return {
          kycStatus: snapshot.kycStatus,
          kycLevel: snapshot.kycLevel,
          documents: snapshot.documents.map(documentDto),
        };
      }),
    submitKycDocument: async ({
      context,
      input,
    }: Call<
      TContext,
      {
        documentType:
          | "passport"
          | "id_card"
          | "drivers_license"
          | "selfie"
          | "proof_of_address";
        fileName: string;
        mimeType: string;
        storageObjectId?: string;
      }
    >) =>
      await invokeProfile(async () =>
        documentDto(
          await service.submitKycDocument(requirePaymentsUser(context), {
            documentType: input.documentType,
            fileName: input.fileName,
            mimeType: input.mimeType,
            storageObjectId: input.storageObjectId,
          }),
        ),
      ),
    listKycDocuments: async ({
      context,
      input,
    }: Call<TContext, { limit?: number; cursor?: string }>) =>
      await invokeProfile(async () => {
        const page = await service.listKycDocuments(requirePaymentsUser(context), input);
        return { items: page.items.map(documentDto), nextCursor: page.nextCursor };
      }),
    getSecurityCenter: async ({ context }: Call<TContext, Record<string, never>>) =>
      await invokeProfile(async () => {
        const snapshot = await service.getSecurityCenter(
          requirePaymentsUser(context),
          context.sessionId ?? null,
        );
        return {
          twoFactorEnabled: snapshot.twoFactorEnabled,
          sessions: snapshot.sessions.map((session) => ({
            id: session.id,
            createdAt: session.createdAt.toISOString(),
            authenticatedAt: session.authenticatedAt.toISOString(),
            expiresAt: session.expiresAt.toISOString(),
            ipAddress: session.ipAddress,
            userAgent: session.userAgent,
            isCurrent: session.isCurrent,
          })),
        };
      }),
    admin: {
      listPendingKycDocuments: async ({
        context,
        input,
      }: Call<TContext, { limit?: number; cursor?: string }>) =>
        await invokeProfile(async () => {
          requirePaymentsAdmin(context);
          const page = await service.listPendingKycDocuments(input);
          return {
            items: page.items.map((item) => ({
              ...documentDto(item),
              userId: item.userId,
              username: item.username,
            })),
            nextCursor: page.nextCursor,
          };
        }),
      approveKycDocument: async ({ context, input }: Call<TContext, { documentId: string }>) =>
        await invokeProfile(async () =>
          documentDto(
            await service.approveKycDocument(requirePaymentsAdmin(context), input.documentId),
          ),
        ),
      rejectKycDocument: async ({
        context,
        input,
      }: Call<TContext, { documentId: string; reviewNote?: string }>) =>
        await invokeProfile(async () =>
          documentDto(
            await service.rejectKycDocument(
              requirePaymentsAdmin(context),
              input.documentId,
              input.reviewNote,
            ),
          ),
        ),
    },
  };
}

export function createContactsActions<TContext extends ProfilesTransportContext>(
  service: ProfilesServicePort = defaultService(),
) {
  return {
    listContacts: async ({
      context,
      input,
    }: Call<TContext, { limit?: number; cursor?: string; trustedOnly?: boolean }>) =>
      await invokeProfile(async () => {
        const page = await service.listContacts(requirePaymentsUser(context), input);
        return { items: page.items.map(contactDto), nextCursor: page.nextCursor };
      }),
    createContact: async ({
      context,
      input,
    }: Call<TContext, { identifier: string; label?: string; isTrusted?: boolean }>) =>
      await invokeProfile(async () =>
        contactDto(await service.createContact(requirePaymentsUser(context), input)),
      ),
    updateContact: async ({
      context,
      input,
    }: Call<TContext, { contactId: string; label?: string; isTrusted?: boolean }>) =>
      await invokeProfile(async () =>
        contactDto(
          await service.updateContact(requirePaymentsUser(context), input.contactId, {
            label: input.label,
            isTrusted: input.isTrusted,
          }),
        ),
      ),
    removeContact: async ({ context, input }: Call<TContext, { contactId: string }>) =>
      await invokeProfile(async () =>
        service.removeContact(requirePaymentsUser(context), input.contactId),
      ),
    blockContact: async ({ context, input }: Call<TContext, { contactUserId: string }>) =>
      await invokeProfile(async () =>
        contactDto(
          await service.blockContact(requirePaymentsUser(context), input.contactUserId),
        ),
      ),
    unblockContact: async ({ context, input }: Call<TContext, { contactUserId: string }>) =>
      await invokeProfile(async () =>
        contactDto(
          await service.unblockContact(requirePaymentsUser(context), input.contactUserId),
        ),
      ),
    listRecentContacts: async ({ context, input }: Call<TContext, { limit?: number }>) =>
      await invokeProfile(async () => {
        const items = await service.listRecentContacts(
          requirePaymentsUser(context),
          input.limit ?? 10,
        );
        return { items: items.map(contactDto), nextCursor: null };
      }),
  };
}
