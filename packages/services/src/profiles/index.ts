import "server-only";

export {
  createProfilePort,
  createProfilesService,
  getKycStatusForUser,
  type ProfilesService,
  type ProfilesServiceDependencies,
} from "./service";
export { ProfileError, PROFILE_ERROR_CODES, isProfileError } from "./errors";
export type { ProfileErrorCode } from "./errors";
export {
  BLOCKED_CONTACT_LABEL,
  KYC_DOCUMENT_STATUSES,
  KYC_STATUSES,
  KYC_TRANSITIONS,
  RESERVED_CONTACT_LABEL_PREFIX,
  RESERVED_USERNAMES,
  USERNAME_MAX_LENGTH,
  USERNAME_MIN_LENGTH,
  canSubmitKycDocument,
  classifyContactIdentifier,
  isBlockedContactLabel,
  isReservedContactLabel,
  kycLevelForStatus,
  nextDocumentStatus,
  normalizeUsername,
  profileStatusAfterKycDecision,
  validateUsername,
  type ContactIdentifierKind,
  type KycDocumentStatus,
  type KycLevel,
  type KycStatusValue,
  type UsernameValidation,
} from "./pure";
export type {
  ContactRecord,
  CreateContactInput,
  KycDocumentRecord,
  KycStatus,
  KycStatusSnapshot,
  ProfilePage,
  PublicProfileRecord,
  SecurityCenterSnapshot,
  SessionSummary,
  SubmitKycDocumentInput,
  UpdateContactInput,
  UpdateMyProfileInput,
  UserProfileRecord,
} from "./contracts";
export type { ProfilePort, ProfilesServicePort } from "./ports";
