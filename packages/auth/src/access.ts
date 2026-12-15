import { createAccessControl } from "better-auth/plugins/access";
import { defaultStatements } from "better-auth/plugins/admin/access";

export const ac = createAccessControl(defaultStatements);

export const superAdmin = ac.newRole({
  user: [
    "create",
    "list",
    "set-role",
    "ban",
    "impersonate",
    "impersonate-admins",
    "delete",
    "set-password",
    "set-email",
    "get",
    "update",
  ],
  session: ["list", "revoke", "delete"],
});
export const adminRole = ac.newRole({
  user: [
    "create",
    "list",
    "set-role",
    "ban",
    "impersonate",
    "delete",
    "set-password",
    "set-email",
    "get",
    "update",
  ],
  session: ["list", "revoke", "delete"],
});
export const user = ac.newRole({ user: [], session: [] });
export const viewer = ac.newRole({ user: ["list"], session: ["list"] });

// Fraud-operations staff. Neither role is an administrator: `adminRoles` in
// the Better Auth admin plugin stays ["admin", "superAdmin"], so the admin
// console remains closed to them. Their case/audit powers are the TrustPay
// safety permission matrix in
// `packages/services/src/safety/rbac.ts` (documented in
// docs/trustpay/privacy/RBAC-MATRIX.md), enforced by the safety service and
// its oRPC transport.
export const analyst = ac.newRole({ user: ["list", "get"], session: [] });
export const auditor = ac.newRole({ user: ["list"], session: ["list"] });

export const roles = {
  superAdmin,
  admin: adminRole,
  user,
  viewer,
  analyst,
  auditor,
} as const;
export type AccessRole = keyof typeof roles;
export const ADMIN_ROLE_NAMES = ["admin", "superAdmin"] as const;
export type AdminRole = (typeof ADMIN_ROLE_NAMES)[number];
export function isAdminRole(role: unknown): role is AdminRole {
  return role === "admin" || role === "superAdmin";
}

export const FRAUD_STAFF_ROLE_NAMES = ["analyst", "auditor"] as const;
export type FraudStaffRole = (typeof FRAUD_STAFF_ROLE_NAMES)[number];
export function isFraudStaffRole(role: unknown): role is FraudStaffRole {
  return role === "analyst" || role === "auditor";
}
