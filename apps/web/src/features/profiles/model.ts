import type { ContactItem, KycDocumentItem, UserProfile } from "./queries";

export function profileInitials(profile: UserProfile | null | undefined): string {
  const source = profile?.displayName ?? profile?.username ?? "TP";
  const parts = source.trim().split(/\s+/).filter(Boolean);
  const initials = parts
    .slice(0, 2)
    .map((part) => part.charAt(0))
    .join("");
  return (initials || "TP").toUpperCase();
}

export function contactTitle(contact: ContactItem): string {
  return contact.label || contact.email || contact.phone || contact.contactUserId || "—";
}

export function contactSubtitle(contact: ContactItem): string | null {
  const identifier = contact.email ?? contact.phone ?? contact.contactUserId;
  if (!identifier) return null;
  return identifier === contact.label ? null : identifier;
}

export type KycStatusKey = "kycNotSubmitted" | "kycPending" | "kycVerified" | "kycRejected";
export type KycDocumentStatusKey = "docPending" | "docApproved" | "docRejected";

export function kycStatusKey(status: string): KycStatusKey {
  switch (status) {
    case "pending":
      return "kycPending";
    case "verified":
      return "kycVerified";
    case "rejected":
      return "kycRejected";
    default:
      return "kycNotSubmitted";
  }
}

export function kycDocumentStatusKey(status: string): KycDocumentStatusKey {
  switch (status) {
    case "approved":
      return "docApproved";
    case "rejected":
      return "docRejected";
    default:
      return "docPending";
  }
}

export type ProfileErrorKey =
  | "usernameTaken"
  | "usernameReserved"
  | "usernameInvalid"
  | "contactExists"
  | "contactNotFound"
  | "contactSelf"
  | "contactBlocked"
  | "kycAlreadyVerified"
  | "kycInvalidTransition"
  | "invalidDocument"
  | "storageInvalid";

const PROFILE_ERROR_KEYS: Readonly<Record<string, ProfileErrorKey>> = {
  PROFILE_USERNAME_TAKEN: "usernameTaken",
  PROFILE_USERNAME_RESERVED: "usernameReserved",
  PROFILE_USERNAME_INVALID: "usernameInvalid",
  PROFILE_CONTACT_EXISTS: "contactExists",
  PROFILE_CONTACT_NOT_FOUND: "contactNotFound",
  PROFILE_NOT_FOUND: "contactNotFound",
  PROFILE_USER_NOT_FOUND: "contactNotFound",
  PROFILE_CONTACT_SELF: "contactSelf",
  PROFILE_CONTACT_BLOCKED: "contactBlocked",
  PROFILE_KYC_ALREADY_VERIFIED: "kycAlreadyVerified",
  PROFILE_KYC_INVALID_TRANSITION: "kycInvalidTransition",
  PROFILE_KYC_DOCUMENT_INVALID: "invalidDocument",
  PROFILE_STORAGE_OBJECT_INVALID: "storageInvalid",
};

/** Maps a raw RPC/service error to a message key in the profiles namespace. */
export function profileErrorKey(error: unknown): ProfileErrorKey | null {
  if (!(error instanceof Error)) return null;
  // The API layer carries the stable machine code in `data.code`.
  const data = Reflect.get(error, "data") as { code?: unknown } | undefined;
  const code = typeof data?.code === "string" ? data.code : error.message;
  return PROFILE_ERROR_KEYS[code] ?? null;
}

export const KYC_DOCUMENT_TYPES = [
  "passport",
  "id_card",
  "drivers_license",
  "selfie",
  "proof_of_address",
] as const satisfies readonly KycDocumentItem["documentType"][];
