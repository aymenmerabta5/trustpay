import "server-only";

import type {
  ContactRecord,
  KycStatusSnapshot,
  ProfilePage,
  PublicProfileRecord,
  UserProfileRecord,
} from "./contracts";

/**
 * Read port exposed to other slices (A03/A04/A08…): username lookup, KYC
 * status for limits/risk signals, contact recency, and block checks.
 * Implemented by `createProfilesService`; `createProfilePort` returns this
 * read-only view.
 */
export interface ProfilePort {
  getByUserId(userId: string): Promise<UserProfileRecord | null>;
  getByUsername(username: string): Promise<PublicProfileRecord | null>;
  /** Lightweight KYC read: `not_submitted`/`none` when no profile exists. */
  getKycStatus(
    userId: string,
  ): Promise<{ kycStatus: KycStatusSnapshot["kycStatus"]; kycLevel: KycStatusSnapshot["kycLevel"] }>;
  isBlocked(ownerUserId: string, contactUserId: string): Promise<boolean>;
  isBlockedEitherWay(firstUserId: string, secondUserId: string): Promise<boolean>;
  listRecentContacts(userId: string, limit?: number): Promise<ContactRecord[]>;
}

/** Full profiles service surface used by the API actions. */
export interface ProfilesServicePort extends ProfilePort {
  getMyProfile(userId: string): Promise<UserProfileRecord>;
  updateMyProfile(
    userId: string,
    input: {
      displayName?: string;
      phone?: string;
      locale?: string;
      avatarStorageObjectId?: string | null;
    },
  ): Promise<UserProfileRecord>;
  setUsername(userId: string, username: string): Promise<UserProfileRecord>;
  checkUsername(
    username: string,
  ): Promise<{ username: string; available: boolean }>;
  getPublicProfileByUsername(username: string): Promise<PublicProfileRecord>;
  getKycStatusSnapshot(userId: string): Promise<KycStatusSnapshot>;
  submitKycDocument(
    userId: string,
    input: { documentType: string; fileName: string; mimeType: string; storageObjectId?: string },
  ): Promise<import("./contracts").KycDocumentRecord>;
  listKycDocuments(
    userId: string,
    input?: { limit?: number; cursor?: string },
  ): Promise<ProfilePage<import("./contracts").KycDocumentRecord>>;
  listPendingKycDocuments(
    input?: { limit?: number; cursor?: string },
  ): Promise<
    ProfilePage<import("./contracts").KycDocumentRecord & { username: string | null }>
  >;
  approveKycDocument(
    adminUserId: string,
    documentId: string,
  ): Promise<import("./contracts").KycDocumentRecord>;
  rejectKycDocument(
    adminUserId: string,
    documentId: string,
    reviewNote?: string,
  ): Promise<import("./contracts").KycDocumentRecord>;
  listContacts(
    userId: string,
    input?: { limit?: number; cursor?: string; trustedOnly?: boolean },
  ): Promise<ProfilePage<ContactRecord>>;
  createContact(
    userId: string,
    input: { identifier: string; label?: string; isTrusted?: boolean },
  ): Promise<ContactRecord>;
  updateContact(
    userId: string,
    contactId: string,
    input: { label?: string; isTrusted?: boolean },
  ): Promise<ContactRecord>;
  removeContact(userId: string, contactId: string): Promise<{ removed: boolean }>;
  blockContact(userId: string, contactUserId: string): Promise<ContactRecord>;
  unblockContact(userId: string, contactUserId: string): Promise<ContactRecord>;
  touchContact(userId: string, contactUserId: string): Promise<boolean>;
  getSecurityCenter(
    userId: string,
    currentSessionId?: string | null,
  ): Promise<import("./contracts").SecurityCenterSnapshot>;
}
