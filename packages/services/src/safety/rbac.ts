// Safety role-based access control.
//
// The shipped roles are the Better Auth roles in `packages/auth/src/access.ts`
// (user, viewer, analyst, auditor, admin, superAdmin). This matrix is the
// TrustPay-specific permission set layered on top; it is enforced in the
// safety service and again in the oRPC transport. Identifiers are never a
// grantable permission: every projection goes through the redaction matrix.

import { SafetyError } from "./errors";
import type { SafetyActor } from "./contracts";

export const SAFETY_PERMISSIONS = [
  "safety:self",
  "safety:report",
  "safety:freeze",
  "queue:read",
  "queue:decide",
  "queue:assign",
  "queue:override",
  "audit:read",
  "retention:run",
] as const;

export type SafetyPermission = (typeof SAFETY_PERMISSIONS)[number];

const CUSTOMER_PERMISSIONS: readonly SafetyPermission[] = [
  "safety:self",
  "safety:report",
  "safety:freeze",
];

const ANALYST_PERMISSIONS: readonly SafetyPermission[] = [
  ...CUSTOMER_PERMISSIONS,
  "queue:read",
  "queue:decide",
];

const AUDITOR_PERMISSIONS: readonly SafetyPermission[] = [
  ...CUSTOMER_PERMISSIONS,
  "queue:read",
  "audit:read",
];

const ADMIN_PERMISSIONS: readonly SafetyPermission[] = [
  ...ANALYST_PERMISSIONS,
  "queue:assign",
  "queue:override",
  "audit:read",
  "retention:run",
];

/**
 * Documented permission matrix keyed by the role values the app ships.
 * `null`/unknown roles are customers with no staff powers.
 */
export const SAFETY_ROLE_MATRIX: Readonly<Record<string, readonly SafetyPermission[]>> = {
  user: CUSTOMER_PERMISSIONS,
  viewer: [],
  analyst: ANALYST_PERMISSIONS,
  auditor: AUDITOR_PERMISSIONS,
  admin: ADMIN_PERMISSIONS,
  superAdmin: SAFETY_PERMISSIONS,
};

export function safetyPermissionsForRole(
  role: string | null | undefined,
): readonly SafetyPermission[] {
  if (typeof role !== "string") return [];
  return SAFETY_ROLE_MATRIX[role] ?? [];
}

export function hasSafetyPermission(
  role: string | null | undefined,
  permission: SafetyPermission,
): boolean {
  return safetyPermissionsForRole(role).includes(permission);
}

/** Throw `SAFETY_FORBIDDEN` unless the actor's role grants `permission`. */
export function requireSafetyPermission(actor: SafetyActor, permission: SafetyPermission): void {
  if (!actor?.userId) {
    throw new SafetyError("SAFETY_UNAUTHENTICATED", "Authentication is required");
  }
  if (!hasSafetyPermission(actor.role, permission)) {
    throw new SafetyError("SAFETY_FORBIDDEN", "The operation is not permitted for this role", {
      meta: { permission },
    });
  }
}
