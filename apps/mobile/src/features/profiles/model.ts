import type { Locale } from "@/lib/i18n";
import enMessages from "./messages/en.json";
import frMessages from "./messages/fr.json";
import arMessages from "./messages/ar.json";
import type { ContactItem } from "./queries";

/**
 * Feature-local copy (A02). The shared mobile catalogs are owned by the
 * integrator (A12 folds these fragments in); until then this module reads
 * the fragment JSONs shipped next to the feature.
 */
const messagesByLocale = { en: enMessages, fr: frMessages, ar: arMessages } as const;

type ProfilesCatalog = (typeof enMessages)["profiles"];
export type ProfilesMessageKey = keyof ProfilesCatalog & string;
export type ProfilesTranslate = (
  key: ProfilesMessageKey,
  values?: Readonly<Record<string, string | number>>,
) => string;

export function createProfilesTranslate(locale: Locale): ProfilesTranslate {
  const catalog = (messagesByLocale[locale] ?? enMessages).profiles as ProfilesCatalog;
  const fallback = enMessages.profiles as ProfilesCatalog;
  return (key, values) => {
    const template = catalog[key] ?? fallback[key] ?? key;
    if (!values) return template;
    return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (token, name: string) =>
      name in values ? String(values[name]) : token,
    );
  };
}

export const PROFILE_LOCALES = [
  { value: "en", label: "English" },
  { value: "fr", label: "Français" },
  { value: "ar", label: "العربية" },
] as const;
export type ProfileLocale = (typeof PROFILE_LOCALES)[number]["value"];

export function normalizeProfileLocale(value: string | null | undefined): ProfileLocale {
  return value === "fr" || value === "ar" ? value : "en";
}

export function profileInitials(
  name: string | null | undefined,
  email: string | null | undefined,
): string {
  const source = name?.trim();
  if (source) {
    const parts = source.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return (parts[0]!.charAt(0) + parts[parts.length - 1]!.charAt(0)).toUpperCase();
    }
    return parts[0]!.slice(0, 2).toUpperCase();
  }
  return email?.slice(0, 2).toUpperCase() || "TP";
}

export function isAdminRole(role: string | null | undefined): boolean {
  return role === "admin" || role === "superAdmin";
}

const MIME_BY_EXTENSION: Readonly<Record<string, string>> = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  heic: "image/heic",
  heif: "image/heif",
};

/** Best-effort MIME type for a picked document; the API re-validates it. */
export function mimeTypeForFileName(fileName: string): string {
  const extension = fileName.includes(".")
    ? fileName.slice(fileName.lastIndexOf(".") + 1).toLowerCase()
    : "";
  return MIME_BY_EXTENSION[extension] ?? "application/octet-stream";
}

export function contactTitle(contact: ContactItem): string {
  return contact.label || contact.email || contact.phone || contact.contactUserId || "—";
}

export function contactSubtitle(contact: ContactItem): string | null {
  const identifier = contact.email ?? contact.phone ?? contact.contactUserId;
  if (!identifier || identifier === contact.label) return null;
  return identifier;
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

export const KYC_DOCUMENT_TYPES = [
  "passport",
  "id_card",
  "drivers_license",
  "selfie",
  "proof_of_address",
] as const;

export type KycDocumentType = (typeof KYC_DOCUMENT_TYPES)[number];

export const DOCUMENT_TYPE_KEYS: Readonly<Record<KycDocumentType, ProfilesMessageKey>> = {
  passport: "docTypePassport",
  id_card: "docTypeIdCard",
  drivers_license: "docTypeDriversLicense",
  selfie: "docTypeSelfie",
  proof_of_address: "docTypeProofOfAddress",
};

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

export function profileErrorKey(error: unknown): ProfileErrorKey | null {
  if (!(error instanceof Error)) return null;
  const data = Reflect.get(error, "data") as { code?: unknown } | undefined;
  const code = typeof data?.code === "string" ? data.code : error.message;
  return PROFILE_ERROR_KEYS[code] ?? null;
}
