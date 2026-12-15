import { describe, expect, it } from "bun:test";
import {
  QUEUE_ROLE_MATRIX,
  queueRoleAllows,
  type QueuePermission,
} from "../src/risk/fraud-service";
import { SAFETY_ROLE_MATRIX, safetyPermissionsForRole } from "../src/safety/rbac";

const QUEUE_PERMISSIONS = [
  "queue:read",
  "queue:decide",
  "queue:assign",
  "queue:override",
] as const satisfies readonly QueuePermission[];

const SHIPPED_ROLES = ["user", "viewer", "analyst", "auditor", "admin", "superAdmin"] as const;

function matrixRoles(permission: QueuePermission): string[] {
  return Object.entries(SAFETY_ROLE_MATRIX)
    .filter(([, permissions]) => permissions.includes(permission))
    .map(([role]) => role)
    .sort();
}

describe("risk queue access mirrors SAFETY_ROLE_MATRIX", () => {
  it("declares every queue permission", () => {
    for (const permission of QUEUE_PERMISSIONS) {
      expect(QUEUE_ROLE_MATRIX[permission]).toBeDefined();
    }
  });

  it("accepts exactly the roles the safety matrix grants", () => {
    for (const permission of QUEUE_PERMISSIONS) {
      expect([...QUEUE_ROLE_MATRIX[permission]].sort()).toEqual(matrixRoles(permission));
    }
  });

  it("agrees with hasSafetyPermission for every shipped role", () => {
    for (const permission of QUEUE_PERMISSIONS) {
      for (const role of SHIPPED_ROLES) {
        expect(queueRoleAllows(role, permission)).toBe(
          safetyPermissionsForRole(role).includes(permission),
        );
      }
    }
  });

  it("keeps an auditor read-only", () => {
    expect(queueRoleAllows("auditor", "queue:read")).toBe(true);
    for (const permission of ["queue:decide", "queue:assign", "queue:override"] as const) {
      expect(queueRoleAllows("auditor", permission)).toBe(false);
    }
  });

  it("never lets an analyst assign or override", () => {
    expect(queueRoleAllows("analyst", "queue:read")).toBe(true);
    expect(queueRoleAllows("analyst", "queue:decide")).toBe(true);
    expect(queueRoleAllows("analyst", "queue:assign")).toBe(false);
    expect(queueRoleAllows("analyst", "queue:override")).toBe(false);
  });

  it("denies customers, viewers and unknown roles", () => {
    for (const role of ["user", "viewer", "mystery", "", null, undefined] as const) {
      for (const permission of QUEUE_PERMISSIONS) {
        expect(queueRoleAllows(role, permission)).toBe(false);
      }
    }
  });
});
