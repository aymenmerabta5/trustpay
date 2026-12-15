import "server-only";
import { users } from "@repo/database";
import type * as admin from "../../admin/index";

export type AdminUserRow = typeof users.$inferSelect;

export function isStoredAdminRole(role: string | null): boolean {
  return role === "admin" || role === "superAdmin";
}

export function toAdminRole(role: string | null): admin.AdminUserRole {
  return isStoredAdminRole(role) ? "admin" : "user";
}

export function isEffectivelyBanned(row: AdminUserRow, observedAt: Date): boolean {
  return (
    row.banned === true && (!row.banExpires || row.banExpires.getTime() > observedAt.getTime())
  );
}
