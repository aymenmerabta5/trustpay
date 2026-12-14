import "server-only";

import type { KycLevel, KycStatusValue } from "./pure";

export type { KycLevel, KycStatusValue };

/** KYC status value exposed to other slices (`ProfilePort.getKycStatus`). */
export type KycStatus = KycStatusValue;

export interface UserProfileRecord {
  userId: string;
  username: string | null;
  displayName: string | null;
  phone: string | null;
  locale: string;
  kycStatus: KycStatusValue;
  kycLevel: KycLevel;
  /** Owned storage object id of the avatar (`users.image`), when set. */
  avatarStorageObjectId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface PublicProfileRecord {
  userId: string;
  username: string | null;
  displayName: string | null;
  avatarStorageObjectId: string | null;
}

export interface KycDocumentRecord {
  id: string;
  userId: string;
  documentType: string;
  status: string;
  fileName: string;
  mimeType: string;
  storageObjectId: string | null;
  reviewNote: string | null;
  reviewedById: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface KycStatusSnapshot {
  kycStatus: KycStatusValue;
  kycLevel: KycLevel;
  documents: KycDocumentRecord[];
}

export interface ContactRecord {
  id: string;
  userId: string;
  contactUserId: string | null;
  email: string | null;
  phone: string | null;
  label: string;
  isTrusted: boolean;
  /** Derived from the reserved blocked label (see `pure.ts`). */
  isBlocked: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface SessionSummary {
  id: string;
  createdAt: Date;
  authenticatedAt: Date;
  expiresAt: Date;
  ipAddress: string | null;
  userAgent: string | null;
  isCurrent: boolean;
}

export interface SecurityCenterSnapshot {
  twoFactorEnabled: boolean;
  sessions: SessionSummary[];
}

export interface ProfilePage<T> {
  items: T[];
  nextCursor: string | null;
}

export interface UpdateMyProfileInput {
  displayName?: string;
  phone?: string;
  locale?: string;
  avatarStorageObjectId?: string | null;
}

export interface SubmitKycDocumentInput {
  documentType: string;
  fileName: string;
  mimeType: string;
  storageObjectId?: string;
}

export interface CreateContactInput {
  identifier: string;
  label?: string;
  isTrusted?: boolean;
}

export interface UpdateContactInput {
  label?: string;
  isTrusted?: boolean;
}
