import type { ApiClient } from "@/lib/orpc";

/** Admin-user DTOs derived from the frozen adminUsers procedures (type-only). */
export type AdminUser = Awaited<ReturnType<ApiClient["adminUsers"]["list"]>>["users"][number];
export type AdminRole = "admin" | "user";

export interface AdminCreateValues {
  name: string;
  email: string;
  password: string;
  role: AdminRole;
}

export const ADMIN_USERS_PAGE_SIZE = 20;
export const ADMIN_SEARCH_MAX_LENGTH = 120;

export function canCreateAdminUser(value: AdminCreateValues): boolean {
  return Boolean(value.name.trim()) && value.email.includes("@") && value.password.length >= 8;
}

export function roleLabelKey(role: string): "roles.admin" | "roles.user" {
  return role === "admin" || role === "superAdmin" ? "roles.admin" : "roles.user";
}

const ADMIN_ERROR_KEYS = {
  ACCOUNT_SUSPENDED: "errors.actorBanned",
  ADMIN_ACTOR_BANNED: "errors.actorBanned",
  ADMIN_FORBIDDEN: "errors.forbidden",
  ADMIN_LAST_ADMIN: "errors.lastAdmin",
  ADMIN_SELF_ACTION: "errors.selfAction",
  ADMIN_USER_NOT_FOUND: "errors.userNotFound",
  BAD_REQUEST: "errors.validation",
  FORBIDDEN: "errors.forbidden",
  INTERNAL_SERVER_ERROR: "errors.requestFailed",
  NOT_FOUND: "errors.userNotFound",
  TOO_MANY_REQUESTS: "errors.rateLimited",
  UNAUTHORIZED: "errors.unauthorized",
  VALIDATION_ERROR: "errors.validation",
} as const;

export type AdminErrorKey = (typeof ADMIN_ERROR_KEYS)[keyof typeof ADMIN_ERROR_KEYS];

/** Machine code carried by an oRPC failure, if any. */
export function adminErrorCode(error: unknown): string | null {
  if (typeof error !== "object" || error === null) return null;
  const data = (error as { data?: unknown }).data;
  if (typeof data === "object" && data !== null) {
    const code = (data as { code?: unknown }).code;
    if (typeof code === "string" && code.length > 0) return code;
  }
  const message = (error as { message?: unknown }).message;
  if (typeof message !== "string") return null;
  const upper = message.toUpperCase();
  return Object.keys(ADMIN_ERROR_KEYS).find((code) => upper.includes(code)) ?? null;
}

export function adminErrorKey(error: unknown): AdminErrorKey | null {
  const code = adminErrorCode(error);
  return code && code in ADMIN_ERROR_KEYS
    ? ADMIN_ERROR_KEYS[code as keyof typeof ADMIN_ERROR_KEYS]
    : null;
}
