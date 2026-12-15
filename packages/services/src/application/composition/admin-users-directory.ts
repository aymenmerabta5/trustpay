import "server-only";
import { and, asc, count, ilike, sql, type SQL } from "drizzle-orm";
import { db, users } from "@repo/database";
import * as admin from "../../admin/index";
import { isEffectivelyBanned, toAdminRole, type AdminUserRow } from "./admin-user-state";

function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (character) => "\\" + character);
}

function rolePredicate(role: admin.AdminUserRole): SQL {
  return role === "admin"
    ? sql`${users.role} in ('admin', 'superAdmin')`
    : sql`coalesce(${users.role}, 'user') not in ('admin', 'superAdmin')`;
}

function statusPredicate(status: admin.AdminUserStatus, observedAt: Date): SQL {
  return status === "suspended"
    ? sql`${users.banned} is true and (${users.banExpires} is null or ${users.banExpires} > ${observedAt})`
    : sql`(coalesce(${users.banned}, false) = false or ${users.banExpires} <= ${observedAt})`;
}

function toAdminUserRisk(row: AdminUserRow, observedAt: Date): admin.AdminUserRisk {
  const banned = isEffectivelyBanned(row, observedAt);
  const suspicion = admin.assessSuspicion(
    {
      incomeMinor: row.incomeMinor,
      monthlySpendMinor: row.monthlySpendMinor,
      banned,
      emailVerified: row.emailVerified,
      accountCreatedAt: row.createdAt,
    },
    observedAt,
  );
  return {
    id: row.id,
    name: row.name || null,
    email: row.email,
    role: toAdminRole(row.role),
    banned,
    emailVerified: row.emailVerified,
    createdAt: row.createdAt,
    incomeMinor: row.incomeMinor,
    monthlySpendMinor: row.monthlySpendMinor,
    riskLevel: suspicion.level,
    suspicion,
  };
}

/**
 * Postgres-backed admin directory. The fraud risk is derived in application
 * code, so a risk filter has to evaluate the SQL-filtered directory before it
 * can paginate the matching accounts.
 */
export async function listAdminUsersWithRisk(
  input: admin.ListAdminUsersInput,
): Promise<admin.ListAdminUsersRiskResult> {
  const observedAt = new Date();
  const search = input.search?.trim() ?? "";
  const conditions: SQL[] = [];
  if (search) conditions.push(ilike(users.email, `%${escapeLikePattern(search)}%`));
  if (input.role) conditions.push(rolePredicate(input.role));
  if (input.status) conditions.push(statusPredicate(input.status, observedAt));
  const where = conditions.length > 0 ? and(...conditions) : undefined;
  const offset = (input.page - 1) * input.limit;
  const orderBy = [asc(users.createdAt), asc(users.id)] as const;

  if (input.riskLevel) {
    const rows = await db
      .select()
      .from(users)
      .where(where)
      .orderBy(...orderBy);
    const matched = rows
      .map((row) => toAdminUserRisk(row, observedAt))
      .filter((user) => user.riskLevel === input.riskLevel);
    return { users: matched.slice(offset, offset + input.limit), total: matched.length };
  }

  const [pageRows, totals] = await Promise.all([
    db
      .select()
      .from(users)
      .where(where)
      .orderBy(...orderBy)
      .limit(input.limit)
      .offset(offset),
    db.select({ value: count() }).from(users).where(where),
  ]);
  return {
    users: pageRows.map((row) => toAdminUserRisk(row, observedAt)),
    total: totals[0]?.value ?? 0,
  };
}
