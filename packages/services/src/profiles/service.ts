import "server-only";

import { and, desc, eq, gt, isNull, ne } from "drizzle-orm";
import {
  auditLogs,
  contacts,
  db as defaultDb,
  kycDocuments,
  sessions,
  storedObjects,
  userProfiles,
  users,
} from "@repo/database";
import type {
  ContactRecord,
  CreateContactInput,
  KycDocumentRecord,
  KycStatusSnapshot,
  ProfilePage,
  PublicProfileRecord,
  SecurityCenterSnapshot,
  UpdateContactInput,
  UpdateMyProfileInput,
  UserProfileRecord,
} from "./contracts";
import { ProfileError, isProfileError } from "./errors";
import type { ProfilePort, ProfilesServicePort } from "./ports";
import {
  BLOCKED_CONTACT_LABEL,
  KYC_STATUSES,
  canSubmitKycDocument,
  classifyContactIdentifier,
  clampPageLimit,
  isBlockedContactLabel,
  isReservedContactLabel,
  kycLevelForStatus,
  nextDocumentStatus,
  normalizeUsername,
  parsePageOffset,
  profileStatusAfterKycDecision,
  validateUsername,
  type KycLevel,
  type KycStatusValue,
} from "./pure";

type Database = typeof defaultDb;
type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];
type ProfileRow = typeof userProfiles.$inferSelect;
type ContactRow = typeof contacts.$inferSelect;
type KycDocRow = typeof kycDocuments.$inferSelect;

export interface ProfilesServiceDependencies {
  database?: Database;
  now?: () => Date;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LOCALES = ["en", "fr", "ar"] as const;

function isUniqueViolation(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < 6 && current !== null && typeof current === "object"; depth += 1) {
    const code = Reflect.get(current, "code");
    if (code === "23505") return true;
    current = Reflect.get(current, "cause");
  }
  return false;
}

function requireUserId(userId: string): string {
  const normalized = userId.trim();
  if (!normalized) {
    throw new ProfileError("PROFILE_UNAUTHENTICATED", "Authentication is required");
  }
  return normalized;
}

function asKycStatus(value: string): KycStatusValue {
  return (KYC_STATUSES as readonly string[]).includes(value)
    ? (value as KycStatusValue)
    : "not_submitted";
}

function asKycLevel(value: string): KycLevel {
  return value === "basic" ? "basic" : "none";
}

async function persist<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (isProfileError(error)) throw error;
    throw new ProfileError("PROFILE_PERSISTENCE_FAILED", "The profile operation could not be committed", {
      cause: error,
    });
  }
}

function toProfile(row: ProfileRow, avatarStorageObjectId: string | null): UserProfileRecord {
  return {
    userId: row.userId,
    username: row.username,
    displayName: row.displayName,
    phone: row.phone,
    locale: row.locale,
    kycStatus: asKycStatus(row.kycStatus),
    kycLevel: asKycLevel(row.kycLevel),
    avatarStorageObjectId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function toPublicProfile(
  row: ProfileRow,
  avatarStorageObjectId: string | null,
): PublicProfileRecord {
  return {
    userId: row.userId,
    username: row.username,
    displayName: row.displayName,
    avatarStorageObjectId,
  };
}

function toDocument(row: KycDocRow): KycDocumentRecord {
  return {
    id: row.id,
    userId: row.userId,
    documentType: row.documentType,
    status: row.status,
    fileName: row.fileName,
    mimeType: row.mimeType,
    storageObjectId: row.storageObjectId,
    reviewNote: row.reviewNote,
    reviewedById: row.reviewedById,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function toContact(row: ContactRow): ContactRecord {
  return {
    id: row.id,
    userId: row.userId,
    contactUserId: row.contactUserId,
    email: row.email,
    phone: row.phone,
    label: isBlockedContactLabel(row.label) ? "" : row.label,
    isTrusted: row.isTrusted,
    isBlocked: isBlockedContactLabel(row.label),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function validateContactLabel(label: string | undefined): string {
  const normalized = (label ?? "").trim();
  if (normalized.length > 120) {
    throw new ProfileError("PROFILE_CONTACT_INVALID", "Contact label is invalid");
  }
  if (isReservedContactLabel(normalized)) {
    throw new ProfileError("PROFILE_CONTACT_INVALID", "Contact label is invalid");
  }
  return normalized;
}

export function createProfilesService(deps: ProfilesServiceDependencies = {}) {
  const database = deps.database ?? defaultDb;
  const now = deps.now ?? (() => new Date());

  async function selectProfileWithAvatar(executor: Database | Tx, userId: string) {
    const [row] = await executor
      .select({ profile: userProfiles, image: users.image })
      .from(userProfiles)
      .leftJoin(users, eq(users.id, userProfiles.userId))
      .where(eq(userProfiles.userId, userId))
      .limit(1);
    return row ?? null;
  }

  async function ensureProfile(tx: Tx, userId: string): Promise<ProfileRow> {
    const [existing] = await tx
      .select()
      .from(userProfiles)
      .where(eq(userProfiles.userId, userId))
      .limit(1);
    if (existing) return existing;
    const [user] = await tx.select().from(users).where(eq(users.id, userId)).limit(1);
    if (!user) {
      throw new ProfileError("PROFILE_USER_NOT_FOUND", "User was not found");
    }
    const [inserted] = await tx
      .insert(userProfiles)
      .values({ userId, displayName: user.name })
      .onConflictDoNothing({ target: userProfiles.userId })
      .returning();
    if (inserted) return inserted;
    const [ raced ] = await tx
      .select()
      .from(userProfiles)
      .where(eq(userProfiles.userId, userId))
      .limit(1);
    if (!raced) throw new ProfileError("PROFILE_PERSISTENCE_FAILED", "Profile could not be created");
    return raced;
  }

  async function verifyOwnedStorageObject(
    tx: Tx,
    ownerUserId: string,
    storageObjectId: string,
    options: { imageOnly: boolean },
  ): Promise<void> {
    if (!UUID_PATTERN.test(storageObjectId)) {
      throw new ProfileError(
        "PROFILE_STORAGE_OBJECT_INVALID",
        "Stored object was not found for this account",
      );
    }
    const [object] = await tx
      .select({ mimeType: storedObjects.mimeType, status: storedObjects.status })
      .from(storedObjects)
      .where(and(eq(storedObjects.id, storageObjectId), eq(storedObjects.ownerId, ownerUserId)))
      .limit(1);
    if (
      !object ||
      object.status !== "ready" ||
      (options.imageOnly && !object.mimeType.startsWith("image/"))
    ) {
      throw new ProfileError(
        "PROFILE_STORAGE_OBJECT_INVALID",
        "Stored object was not found for this account",
      );
    }
  }

  async function audit(
    tx: Tx,
    entry: {
      actorUserId: string;
      action: string;
      entityType: string;
      entityId: string;
      meta?: Readonly<Record<string, unknown>>;
    },
  ): Promise<void> {
    await tx.insert(auditLogs).values({
      actorUserId: entry.actorUserId,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId,
      meta: entry.meta ?? {},
    });
  }

  async function resolveContactTarget(identifier: string): Promise<{
    contactUserId: string | null;
    email: string | null;
    phone: string | null;
  }> {
    const trimmed = identifier.trim();
    if (!trimmed) {
      throw new ProfileError("PROFILE_CONTACT_INVALID", "Contact identifier is invalid");
    }
    const [direct] = await database
      .select({ id: users.id, email: users.email })
      .from(users)
      .where(eq(users.id, trimmed))
      .limit(1);
    if (direct) return { contactUserId: direct.id, email: direct.email, phone: null };

    const classified = classifyContactIdentifier(trimmed);
    if (classified.kind === "username") {
      const [profile] = await database
        .select({ userId: userProfiles.userId, phone: userProfiles.phone })
        .from(userProfiles)
        .where(eq(userProfiles.username, classified.value))
        .limit(1);
      if (!profile) {
        throw new ProfileError("PROFILE_CONTACT_NOT_FOUND", "Contact was not found");
      }
      const [user] = await database
        .select({ email: users.email })
        .from(users)
        .where(eq(users.id, profile.userId))
        .limit(1);
      return { contactUserId: profile.userId, email: user?.email ?? null, phone: profile.phone };
    }
    if (classified.kind === "email") {
      const [user] = await database
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, classified.value))
        .limit(1);
      if (!user) {
        throw new ProfileError("PROFILE_CONTACT_NOT_FOUND", "Contact was not found");
      }
      return { contactUserId: user.id, email: classified.value, phone: null };
    }
    return { contactUserId: null, email: null, phone: classified.value };
  }

  const service: ProfilesServicePort = {
    async getByUserId(userId) {
      const ownerId = requireUserId(userId);
      return await persist(async () => {
        const found = await selectProfileWithAvatar(database, ownerId);
        return found ? toProfile(found.profile, found.image) : null;
      });
    },

    async getByUsername(username) {
      const normalized = normalizeUsername(username);
      return await persist(async () => {
        const [found] = await database
          .select({ profile: userProfiles, image: users.image })
          .from(userProfiles)
          .leftJoin(users, eq(users.id, userProfiles.userId))
          .where(eq(userProfiles.username, normalized))
          .limit(1);
        return found ? toPublicProfile(found.profile, found.image) : null;
      });
    },

    async getKycStatus(userId) {
      const ownerId = requireUserId(userId);
      return await persist(async () => {
        const [profile] = await database
          .select({ kycStatus: userProfiles.kycStatus, kycLevel: userProfiles.kycLevel })
          .from(userProfiles)
          .where(eq(userProfiles.userId, ownerId))
          .limit(1);
        if (!profile) return { kycStatus: "not_submitted" as const, kycLevel: "none" as const };
        return {
          kycStatus: asKycStatus(profile.kycStatus),
          kycLevel: asKycLevel(profile.kycLevel),
        };
      });
    },

    async isBlocked(ownerUserId, contactUserId) {
      const ownerId = requireUserId(ownerUserId);
      return await persist(async () => {
        const [row] = await database
          .select({ label: contacts.label })
          .from(contacts)
          .where(
            and(eq(contacts.userId, ownerId), eq(contacts.contactUserId, contactUserId.trim())),
          )
          .limit(1);
        return row ? isBlockedContactLabel(row.label) : false;
      });
    },

    async isBlockedEitherWay(firstUserId, secondUserId) {
      return (
        (await this.isBlocked(firstUserId, secondUserId)) ||
        (await this.isBlocked(secondUserId, firstUserId))
      );
    },

    async listRecentContacts(userId, limit = 10) {
      const ownerId = requireUserId(userId);
      const boundedLimit = clampPageLimit(limit);
      return await persist(async () => {
        const rows = await database
          .select()
          .from(contacts)
          .where(
            and(eq(contacts.userId, ownerId), ne(contacts.label, BLOCKED_CONTACT_LABEL)),
          )
          .orderBy(desc(contacts.updatedAt), desc(contacts.id))
          .limit(boundedLimit);
        return rows.map(toContact);
      });
    },

    async getMyProfile(userId) {
      const ownerId = requireUserId(userId);
      return await persist(() =>
        database.transaction(async (tx) => {
          await ensureProfile(tx, ownerId);
          const found = await selectProfileWithAvatar(tx, ownerId);
          if (!found) throw new ProfileError("PROFILE_NOT_FOUND", "Profile was not found");
          return toProfile(found.profile, found.image);
        }),
      );
    },

    async updateMyProfile(userId, input: UpdateMyProfileInput) {
      const ownerId = requireUserId(userId);
      if (input.locale !== undefined && !(LOCALES as readonly string[]).includes(input.locale)) {
        throw new ProfileError("PROFILE_INVALID_INPUT", "Locale is invalid");
      }
      return await persist(() =>
        database.transaction(async (tx) => {
          await ensureProfile(tx, ownerId);
          const at = now();
          const patch: Partial<ProfileRow> = { updatedAt: at };
          if (input.displayName !== undefined) patch.displayName = input.displayName.trim() || null;
          if (input.phone !== undefined) patch.phone = input.phone.trim() || null;
          if (input.locale !== undefined) patch.locale = input.locale;
          if (Object.keys(patch).length > 1) {
            await tx.update(userProfiles).set(patch).where(eq(userProfiles.userId, ownerId));
          }
          if (input.avatarStorageObjectId !== undefined) {
            if (input.avatarStorageObjectId === null) {
              await tx.update(users).set({ image: null, updatedAt: at }).where(eq(users.id, ownerId));
            } else {
              await verifyOwnedStorageObject(tx, ownerId, input.avatarStorageObjectId, {
                imageOnly: true,
              });
              await tx
                .update(users)
                .set({ image: input.avatarStorageObjectId, updatedAt: at })
                .where(eq(users.id, ownerId));
            }
          }
          const found = await selectProfileWithAvatar(tx, ownerId);
          if (!found) throw new ProfileError("PROFILE_NOT_FOUND", "Profile was not found");
          return toProfile(found.profile, found.image);
        }),
      );
    },

    async setUsername(userId, username) {
      const ownerId = requireUserId(userId);
      const validation = validateUsername(username);
      if (!validation.ok) {
        throw new ProfileError(
          validation.reason === "reserved" ? "PROFILE_USERNAME_RESERVED" : "PROFILE_USERNAME_INVALID",
          validation.reason === "reserved" ? "Username is reserved" : "Username is invalid",
        );
      }
      const normalized = validation.username;
      return await persist(() =>
        database.transaction(async (tx) => {
          const profile = await ensureProfile(tx, ownerId);
          if (profile.username === normalized) {
            const found = await selectProfileWithAvatar(tx, ownerId);
            if (!found) throw new ProfileError("PROFILE_NOT_FOUND", "Profile was not found");
            return toProfile(found.profile, found.image);
          }
          try {
            await tx
              .update(userProfiles)
              .set({ username: normalized, updatedAt: now() })
              .where(eq(userProfiles.userId, ownerId));
          } catch (error) {
            if (isUniqueViolation(error)) {
              throw new ProfileError("PROFILE_USERNAME_TAKEN", "Username is already taken", {
                cause: error,
              });
            }
            throw error;
          }
          await audit(tx, {
            actorUserId: ownerId,
            action: "profile.username_changed",
            entityType: "user_profile",
            entityId: profile.id,
            meta: { username: normalized },
          });
          const found = await selectProfileWithAvatar(tx, ownerId);
          if (!found) throw new ProfileError("PROFILE_NOT_FOUND", "Profile was not found");
          return toProfile(found.profile, found.image);
        }),
      );
    },

    async checkUsername(username) {
      const validation = validateUsername(username);
      if (!validation.ok) return { username: validation.username, available: false };
      return await persist(async () => {
        const [existing] = await database
          .select({ userId: userProfiles.userId })
          .from(userProfiles)
          .where(eq(userProfiles.username, validation.username))
          .limit(1);
        return { username: validation.username, available: !existing };
      });
    },

    async getPublicProfileByUsername(username) {
      const found = await this.getByUsername(username);
      if (!found) throw new ProfileError("PROFILE_NOT_FOUND", "Profile was not found");
      return found;
    },

    async getKycStatusSnapshot(userId) {
      const ownerId = requireUserId(userId);
      return await persist(() =>
        database.transaction(async (tx) => {
          const profile = await ensureProfile(tx, ownerId);
          const documents = await tx
            .select()
            .from(kycDocuments)
            .where(eq(kycDocuments.userId, ownerId))
            .orderBy(desc(kycDocuments.createdAt), desc(kycDocuments.id));
          const snapshot: KycStatusSnapshot = {
            kycStatus: asKycStatus(profile.kycStatus),
            kycLevel: asKycLevel(profile.kycLevel),
            documents: documents.map(toDocument),
          };
          return snapshot;
        }),
      );
    },

    async submitKycDocument(userId, input) {
      const ownerId = requireUserId(userId);
      const mimeType = input.mimeType.trim().toLowerCase();
      if (!mimeType.startsWith("image/") && mimeType !== "application/pdf") {
        throw new ProfileError(
          "PROFILE_KYC_DOCUMENT_INVALID",
          "KYC document must be an image or PDF",
        );
      }
      return await persist(() =>
        database.transaction(async (tx) => {
          const [profile] = await tx
            .select()
            .from(userProfiles)
            .where(eq(userProfiles.userId, ownerId))
            .limit(1)
            .for("update");
          const ensured = profile ?? (await ensureProfile(tx, ownerId));
          const locked: ProfileRow = profile ?? ensured;
          const status = asKycStatus(locked.kycStatus);
          if (status === "verified") {
            throw new ProfileError(
              "PROFILE_KYC_ALREADY_VERIFIED",
              "KYC is already verified",
            );
          }
          if (!canSubmitKycDocument(status)) {
            throw new ProfileError(
              "PROFILE_KYC_INVALID_TRANSITION",
              "KYC documents cannot be submitted in the current state",
            );
          }
          if (input.storageObjectId) {
            await verifyOwnedStorageObject(tx, ownerId, input.storageObjectId, {
              imageOnly: false,
            });
          }
          const [document] = await tx
            .insert(kycDocuments)
            .values({
              userId: ownerId,
              profileId: locked.id,
              documentType: input.documentType,
              status: "pending",
              storageObjectId: input.storageObjectId ?? null,
              fileName: input.fileName.trim(),
              mimeType,
            })
            .returning();
          if (!document) {
            throw new ProfileError("PROFILE_PERSISTENCE_FAILED", "KYC document could not be saved");
          }
          await tx
            .update(userProfiles)
            .set({ kycStatus: "pending", updatedAt: now() })
            .where(eq(userProfiles.id, locked.id));
          await audit(tx, {
            actorUserId: ownerId,
            action: "profile.kyc_submitted",
            entityType: "kyc_document",
            entityId: document.id,
            meta: { documentType: input.documentType },
          });
          return toDocument(document);
        }),
      );
    },

    async listKycDocuments(userId, input = {}) {
      const ownerId = requireUserId(userId);
      const limit = clampPageLimit(input.limit);
      const offset = parsePageOffset(input.cursor);
      return await persist(async () => {
        const rows = await database
          .select()
          .from(kycDocuments)
          .where(eq(kycDocuments.userId, ownerId))
          .orderBy(desc(kycDocuments.createdAt), desc(kycDocuments.id))
          .limit(limit + 1)
          .offset(offset);
        const page = rows.slice(0, limit);
        const result: ProfilePage<KycDocumentRecord> = {
          items: page.map(toDocument),
          nextCursor: rows.length > limit ? String(offset + limit) : null,
        };
        return result;
      });
    },

    async listPendingKycDocuments(input = {}) {
      const limit = clampPageLimit(input.limit);
      const offset = parsePageOffset(input.cursor);
      return await persist(async () => {
        const rows = await database
          .select({ document: kycDocuments, username: userProfiles.username })
          .from(kycDocuments)
          .innerJoin(userProfiles, eq(userProfiles.id, kycDocuments.profileId))
          .where(eq(kycDocuments.status, "pending"))
          .orderBy(kycDocuments.createdAt, kycDocuments.id)
          .limit(limit + 1)
          .offset(offset);
        const page = rows.slice(0, limit);
        const result: ProfilePage<KycDocumentRecord & { username: string | null }> = {
          items: page.map((row) => ({ ...toDocument(row.document), username: row.username })),
          nextCursor: rows.length > limit ? String(offset + limit) : null,
        };
        return result;
      });
    },

    async approveKycDocument(adminUserId, documentId) {
      const adminId = requireUserId(adminUserId);
      return await persist(() =>
        database.transaction(async (tx) => {
          const [document] = await tx
            .select()
            .from(kycDocuments)
            .where(eq(kycDocuments.id, documentId.trim()))
            .limit(1)
            .for("update");
          if (!document) throw new ProfileError("PROFILE_NOT_FOUND", "KYC document was not found");
          if (!nextDocumentStatus(document.status, "approve")) {
            throw new ProfileError(
              "PROFILE_KYC_INVALID_TRANSITION",
              "Only a pending KYC document can be approved",
            );
          }
          const [updated] = await tx
            .update(kycDocuments)
            .set({
              status: "approved",
              reviewedById: adminId,
              reviewNote: null,
              updatedAt: now(),
            })
            .where(eq(kycDocuments.id, document.id))
            .returning();
          await tx
            .update(userProfiles)
            .set({ kycStatus: "verified", kycLevel: "basic", updatedAt: now() })
            .where(eq(userProfiles.id, document.profileId));
          await audit(tx, {
            actorUserId: adminId,
            action: "profile.kyc_approved",
            entityType: "kyc_document",
            entityId: document.id,
            meta: { userId: document.userId },
          });
          return toDocument(updated ?? document);
        }),
      );
    },

    async rejectKycDocument(adminUserId, documentId, reviewNote) {
      const adminId = requireUserId(adminUserId);
      const note = (reviewNote ?? "").trim().slice(0, 500) || null;
      return await persist(() =>
        database.transaction(async (tx) => {
          const [document] = await tx
            .select()
            .from(kycDocuments)
            .where(eq(kycDocuments.id, documentId.trim()))
            .limit(1)
            .for("update");
          if (!document) throw new ProfileError("PROFILE_NOT_FOUND", "KYC document was not found");
          if (!nextDocumentStatus(document.status, "reject")) {
            throw new ProfileError(
              "PROFILE_KYC_INVALID_TRANSITION",
              "Only a pending KYC document can be rejected",
            );
          }
          const [profile] = await tx
            .select()
            .from(userProfiles)
            .where(eq(userProfiles.id, document.profileId))
            .limit(1)
            .for("update");
          const [updated] = await tx
            .update(kycDocuments)
            .set({
              status: "rejected",
              reviewedById: adminId,
              reviewNote: note,
              updatedAt: now(),
            })
            .where(eq(kycDocuments.id, document.id))
            .returning();
          const [otherPending] = await tx
            .select({ id: kycDocuments.id })
            .from(kycDocuments)
            .where(
              and(
                eq(kycDocuments.userId, document.userId),
                eq(kycDocuments.status, "pending"),
                ne(kycDocuments.id, document.id),
              ),
            )
            .limit(1);
          const nextStatus = profileStatusAfterKycDecision({
            currentStatus: profile ? asKycStatus(profile.kycStatus) : "pending",
            decision: "reject",
            hasOtherPendingDocuments: Boolean(otherPending),
          });
          if (profile) {
            await tx
              .update(userProfiles)
              .set({
                kycStatus: nextStatus,
                kycLevel: kycLevelForStatus(nextStatus),
                updatedAt: now(),
              })
              .where(eq(userProfiles.id, profile.id));
          }
          await audit(tx, {
            actorUserId: adminId,
            action: "profile.kyc_rejected",
            entityType: "kyc_document",
            entityId: document.id,
            meta: { userId: document.userId, reviewNotePresent: note !== null },
          });
          return toDocument(updated ?? document);
        }),
      );
    },

    async listContacts(userId, input = {}) {
      const ownerId = requireUserId(userId);
      const limit = clampPageLimit(input.limit);
      const offset = parsePageOffset(input.cursor);
      return await persist(async () => {
        const conditions = [eq(contacts.userId, ownerId)];
        if (input.trustedOnly) conditions.push(eq(contacts.isTrusted, true));
        const rows = await database
          .select()
          .from(contacts)
          .where(and(...conditions))
          .orderBy(desc(contacts.createdAt), desc(contacts.id))
          .limit(limit + 1)
          .offset(offset);
        const page = rows.slice(0, limit);
        const result: ProfilePage<ContactRecord> = {
          items: page.map(toContact),
          nextCursor: rows.length > limit ? String(offset + limit) : null,
        };
        return result;
      });
    },

    async createContact(userId, input: CreateContactInput) {
      const ownerId = requireUserId(userId);
      const label = validateContactLabel(input.label);
      const target = await persist(() => resolveContactTarget(input.identifier));
      if (target.contactUserId !== null && target.contactUserId === ownerId) {
        throw new ProfileError("PROFILE_CONTACT_SELF", "A contact cannot be yourself");
      }
      return await persist(() =>
        database.transaction(async (tx) => {
          if (target.contactUserId) {
            const [existing] = await tx
              .select({ id: contacts.id })
              .from(contacts)
              .where(
                and(
                  eq(contacts.userId, ownerId),
                  eq(contacts.contactUserId, target.contactUserId),
                ),
              )
              .limit(1);
            if (existing) {
              throw new ProfileError("PROFILE_CONTACT_EXISTS", "Contact already exists");
            }
          }
          try {
            const [inserted] = await tx
              .insert(contacts)
              .values({
                userId: ownerId,
                contactUserId: target.contactUserId,
                email: target.email,
                phone: target.phone,
                label,
                isTrusted: input.isTrusted ?? false,
              })
              .onConflictDoNothing({
                target: [contacts.userId, contacts.contactUserId],
              })
              .returning();
            if (!inserted) {
              throw new ProfileError("PROFILE_CONTACT_EXISTS", "Contact already exists");
            }
            return toContact(inserted);
          } catch (error) {
            if (isUniqueViolation(error)) {
              throw new ProfileError("PROFILE_CONTACT_EXISTS", "Contact already exists", {
                cause: error,
              });
            }
            throw error;
          }
        }),
      );
    },

    async updateContact(userId, contactId, input: UpdateContactInput) {
      const ownerId = requireUserId(userId);
      const label = input.label === undefined ? undefined : validateContactLabel(input.label);
      return await persist(() =>
        database.transaction(async (tx) => {
          const [existing] = await tx
            .select()
            .from(contacts)
            .where(and(eq(contacts.id, contactId.trim()), eq(contacts.userId, ownerId)))
            .limit(1)
            .for("update");
          if (!existing) {
            throw new ProfileError("PROFILE_CONTACT_NOT_FOUND", "Contact was not found");
          }
          if (isBlockedContactLabel(existing.label)) {
            throw new ProfileError(
              "PROFILE_CONTACT_BLOCKED",
              "Unblock this contact before editing it",
            );
          }
          const [updated] = await tx
            .update(contacts)
            .set({
              ...(label === undefined ? {} : { label }),
              ...(input.isTrusted === undefined ? {} : { isTrusted: input.isTrusted }),
              updatedAt: now(),
            })
            .where(eq(contacts.id, existing.id))
            .returning();
          return toContact(updated ?? existing);
        }),
      );
    },

    async removeContact(userId, contactId) {
      const ownerId = requireUserId(userId);
      return await persist(() =>
        database.transaction(async (tx) => {
          const [removed] = await tx
            .delete(contacts)
            .where(and(eq(contacts.id, contactId.trim()), eq(contacts.userId, ownerId)))
            .returning({ id: contacts.id });
          if (!removed) {
            throw new ProfileError("PROFILE_CONTACT_NOT_FOUND", "Contact was not found");
          }
          return { removed: true };
        }),
      );
    },

    async blockContact(userId, contactUserId) {
      const ownerId = requireUserId(userId);
      const targetId = contactUserId.trim();
      if (targetId === ownerId) {
        throw new ProfileError("PROFILE_CONTACT_SELF", "A contact cannot be yourself");
      }
      return await persist(() =>
        database.transaction(async (tx) => {
          const [target] = await tx
            .select({ id: users.id, email: users.email })
            .from(users)
            .where(eq(users.id, targetId))
            .limit(1);
          if (!target) {
            throw new ProfileError("PROFILE_USER_NOT_FOUND", "User was not found");
          }
          const at = now();
          const [row] = await tx
            .insert(contacts)
            .values({
              userId: ownerId,
              contactUserId: target.id,
              email: target.email,
              phone: null,
              label: BLOCKED_CONTACT_LABEL,
              isTrusted: false,
            })
            .onConflictDoUpdate({
              target: [contacts.userId, contacts.contactUserId],
              set: { label: BLOCKED_CONTACT_LABEL, isTrusted: false, updatedAt: at },
            })
            .returning();
          if (!row) throw new ProfileError("PROFILE_PERSISTENCE_FAILED", "Contact could not be blocked");
          await audit(tx, {
            actorUserId: ownerId,
            action: "profile.contact_blocked",
            entityType: "contact",
            entityId: row.id,
            meta: { contactUserId: target.id },
          });
          return toContact(row);
        }),
      );
    },

    async unblockContact(userId, contactUserId) {
      const ownerId = requireUserId(userId);
      const targetId = contactUserId.trim();
      return await persist(() =>
        database.transaction(async (tx) => {
          const [existing] = await tx
            .select()
            .from(contacts)
            .where(and(eq(contacts.userId, ownerId), eq(contacts.contactUserId, targetId)))
            .limit(1)
            .for("update");
          if (!existing) {
            throw new ProfileError("PROFILE_CONTACT_NOT_FOUND", "Contact was not found");
          }
          if (!isBlockedContactLabel(existing.label)) return toContact(existing);
          const [updated] = await tx
            .update(contacts)
            .set({ label: "", isTrusted: false, updatedAt: now() })
            .where(eq(contacts.id, existing.id))
            .returning();
          await audit(tx, {
            actorUserId: ownerId,
            action: "profile.contact_unblocked",
            entityType: "contact",
            entityId: existing.id,
            meta: { contactUserId: targetId },
          });
          return toContact(updated ?? existing);
        }),
      );
    },

    async touchContact(userId, contactUserId) {
      const ownerId = requireUserId(userId);
      return await persist(async () => {
        const updated = await database
          .update(contacts)
          .set({ updatedAt: now() })
          .where(
            and(eq(contacts.userId, ownerId), eq(contacts.contactUserId, contactUserId.trim())),
          )
          .returning({ id: contacts.id });
        return updated.length > 0;
      });
    },

    async getSecurityCenter(userId, currentSessionId) {
      const ownerId = requireUserId(userId);
      return await persist(async () => {
        const [user] = await database
          .select({ twoFactorEnabled: users.twoFactorEnabled })
          .from(users)
          .where(eq(users.id, ownerId))
          .limit(1);
        if (!user) throw new ProfileError("PROFILE_USER_NOT_FOUND", "User was not found");
        const rows = await database
          .select({
            id: sessions.id,
            createdAt: sessions.createdAt,
            authenticatedAt: sessions.authenticatedAt,
            expiresAt: sessions.expiresAt,
            ipAddress: sessions.ipAddress,
            userAgent: sessions.userAgent,
          })
          .from(sessions)
          .where(
            and(
              eq(sessions.userId, ownerId),
              isNull(sessions.revokedAt),
              gt(sessions.expiresAt, now()),
            ),
          )
          .orderBy(desc(sessions.createdAt))
          .limit(10);
        const snapshot: SecurityCenterSnapshot = {
          twoFactorEnabled: user.twoFactorEnabled ?? false,
          sessions: rows.map((row) => ({
            ...row,
            isCurrent: currentSessionId != null && row.id === currentSessionId,
          })),
        };
        return snapshot;
      });
    },
  };

  return service;
}

export type ProfilesService = ReturnType<typeof createProfilesService>;

/**
 * Read-only port for other slices (A04 contacts/block checks, A08 KYC
 * signals). Safe to construct per request; defaults to the shared database.
 */
export function createProfilePort(deps: ProfilesServiceDependencies = {}): ProfilePort {
  const service = createProfilesService(deps);
  return {
    getByUserId: (userId) => service.getByUserId(userId),
    getByUsername: (username) => service.getByUsername(username),
    getKycStatus: (userId) => service.getKycStatus(userId),
    isBlocked: (ownerUserId, contactUserId) => service.isBlocked(ownerUserId, contactUserId),
    isBlockedEitherWay: (firstUserId, secondUserId) =>
      service.isBlockedEitherWay(firstUserId, secondUserId),
    listRecentContacts: (userId, limit) => service.listRecentContacts(userId, limit),
  };
}

/** Standalone KYC read used by risk/limit checks that only need the status. */
export async function getKycStatusForUser(
  userId: string,
  deps: ProfilesServiceDependencies = {},
): Promise<{ kycStatus: KycStatusValue; kycLevel: KycLevel }> {
  return await createProfilePort(deps).getKycStatus(userId);
}

