import "server-only";

export const PROFILE_ERROR_CODES = [
  "PROFILE_UNAUTHENTICATED",
  "PROFILE_NOT_FOUND",
  "PROFILE_USER_NOT_FOUND",
  "PROFILE_CONTACT_NOT_FOUND",
  "PROFILE_USERNAME_INVALID",
  "PROFILE_USERNAME_RESERVED",
  "PROFILE_USERNAME_TAKEN",
  "PROFILE_KYC_INVALID_TRANSITION",
  "PROFILE_KYC_ALREADY_VERIFIED",
  "PROFILE_KYC_DOCUMENT_INVALID",
  "PROFILE_CONTACT_INVALID",
  "PROFILE_CONTACT_SELF",
  "PROFILE_CONTACT_EXISTS",
  "PROFILE_CONTACT_BLOCKED",
  "PROFILE_STORAGE_OBJECT_INVALID",
  "PROFILE_INVALID_INPUT",
  "PROFILE_PERSISTENCE_FAILED",
] as const;
export type ProfileErrorCode = (typeof PROFILE_ERROR_CODES)[number];

export class ProfileError<TCode extends ProfileErrorCode = ProfileErrorCode> extends Error {
  readonly code: TCode;

  constructor(code: TCode, message: string, options?: { cause?: unknown }) {
    super(message);
    this.name = "ProfileError";
    this.code = code;
    if (options?.cause !== undefined) this.cause = options.cause;
  }
}

export function isProfileError(error: unknown): error is ProfileError {
  return error instanceof ProfileError;
}
