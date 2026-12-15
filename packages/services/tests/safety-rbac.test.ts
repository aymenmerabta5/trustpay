import { describe, expect, it } from "bun:test";
import {
  SAFETY_PERMISSIONS,
  hasSafetyPermission,
  requireSafetyPermission,
  safetyPermissionsForRole,
  type SafetyPermission,
} from "../src/safety/rbac";
import { isSafetyError } from "../src/safety/errors";

const CONTROL_PLANE_PERMISSIONS = [
  "agent:read",
  "agent:run",
  "agent:control",
  "action:approve",
  "action:revoke",
  "control:kill-switch",
] as const satisfies readonly SafetyPermission[];

describe("safety permission matrix", () => {
  it("declares every control-plane permission", () => {
    for (const permission of CONTROL_PLANE_PERMISSIONS) {
      expect(SAFETY_PERMISSIONS).toContain(permission);
    }
  });

  it("gives customers only self-service protections", () => {
    expect(safetyPermissionsForRole("user").sort()).toEqual(
      ["safety:freeze", "safety:report", "safety:self"].sort(),
    );
    expect(hasSafetyPermission("user", "queue:read")).toBe(false);
    expect(hasSafetyPermission("user", "retention:run")).toBe(false);
    expect(hasSafetyPermission("user", "audit:read")).toBe(false);
    for (const permission of CONTROL_PLANE_PERMISSIONS) {
      expect(hasSafetyPermission("user", permission)).toBe(false);
    }
  });

  it("lets an analyst read and decide cases but not assign, override or audit", () => {
    expect(hasSafetyPermission("analyst", "queue:read")).toBe(true);
    expect(hasSafetyPermission("analyst", "queue:decide")).toBe(true);
    expect(hasSafetyPermission("analyst", "queue:assign")).toBe(false);
    expect(hasSafetyPermission("analyst", "queue:override")).toBe(false);
    expect(hasSafetyPermission("analyst", "audit:read")).toBe(false);
    expect(hasSafetyPermission("analyst", "retention:run")).toBe(false);
  });

  it("lets an analyst read and run agents, approve and revoke actions, but not control them", () => {
    expect(hasSafetyPermission("analyst", "agent:read")).toBe(true);
    expect(hasSafetyPermission("analyst", "agent:run")).toBe(true);
    expect(hasSafetyPermission("analyst", "action:approve")).toBe(true);
    expect(hasSafetyPermission("analyst", "action:revoke")).toBe(true);
    expect(hasSafetyPermission("analyst", "agent:control")).toBe(false);
    expect(hasSafetyPermission("analyst", "control:kill-switch")).toBe(false);
  });

  it("lets an auditor read cases and audit data but never decide", () => {
    expect(hasSafetyPermission("auditor", "queue:read")).toBe(true);
    expect(hasSafetyPermission("auditor", "audit:read")).toBe(true);
    expect(hasSafetyPermission("auditor", "queue:decide")).toBe(false);
    expect(hasSafetyPermission("auditor", "retention:run")).toBe(false);
  });

  it("lets an auditor read agent activity but never run, approve, revoke or control", () => {
    expect(hasSafetyPermission("auditor", "agent:read")).toBe(true);
    for (const permission of [
      "agent:run",
      "agent:control",
      "action:approve",
      "action:revoke",
      "control:kill-switch",
    ] as const) {
      expect(hasSafetyPermission("auditor", permission)).toBe(false);
    }
  });

  it("reserves assignment, override and retention for administrators", () => {
    for (const role of ["admin", "superAdmin"]) {
      expect(hasSafetyPermission(role, "queue:assign")).toBe(true);
      expect(hasSafetyPermission(role, "queue:override")).toBe(true);
      expect(hasSafetyPermission(role, "retention:run")).toBe(true);
      expect(hasSafetyPermission(role, "audit:read")).toBe(true);
    }
    expect(safetyPermissionsForRole("superAdmin")).toEqual(SAFETY_PERMISSIONS);
  });

  it("gives administrators every control-plane permission", () => {
    for (const role of ["admin", "superAdmin"]) {
      for (const permission of CONTROL_PLANE_PERMISSIONS) {
        expect(hasSafetyPermission(role, permission)).toBe(true);
      }
    }
    expect(safetyPermissionsForRole("superAdmin")).toEqual(SAFETY_PERMISSIONS);
  });

  it("denies unknown and viewer roles", () => {
    for (const role of ["viewer", "mystery", "", null, undefined] as const) {
      expect(safetyPermissionsForRole(role)).toEqual([]);
    }
    for (const permission of CONTROL_PLANE_PERMISSIONS) {
      expect(hasSafetyPermission("viewer", permission)).toBe(false);
    }
  });

  it("throws a typed error on denial", () => {
    try {
      requireSafetyPermission({ userId: "u1", role: "auditor" }, "queue:decide");
      throw new Error("should have thrown");
    } catch (error) {
      expect(isSafetyError(error)).toBe(true);
      if (isSafetyError(error)) {
        expect(error.code).toBe("SAFETY_FORBIDDEN");
        expect(error.meta).toEqual({ permission: "queue:decide" });
      }
    }
  });

  it("rejects an unauthenticated actor before checking the role", () => {
    try {
      requireSafetyPermission({ userId: "" }, "safety:self");
      throw new Error("should have thrown");
    } catch (error) {
      expect(isSafetyError(error) && error.code).toBe("SAFETY_UNAUTHENTICATED");
    }
  });
});
