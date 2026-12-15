import "server-only";
import { AdminServiceError } from "./errors";
import {
  assertAdminActor,
  assertCanChangeBan,
  assertCanChangeRole,
  assessSuspicion,
} from "./policy";
import type {
  AdminAuditPort,
  AdminIdentityPort,
  AdminUserCreationPort,
  AdminUserFinancialsPort,
} from "./ports";
import type {
  AdminActor,
  AdminUser,
  AdminUserRisk,
  AdminUserRole,
  CreateAdminUserInput,
  ListAdminUsersInput,
  ListAdminUsersRiskResult,
  UserFinancialProfile,
} from "./contracts";

export interface AdminServiceDependencies {
  identity: AdminIdentityPort;
  audit: AdminAuditPort;
  financials: AdminUserFinancialsPort;
  userCreation?: AdminUserCreationPort;
  now?: () => Date;
}

const EMPTY_FINANCIAL_PROFILE: UserFinancialProfile = { incomeMinor: 0, monthlySpendMinor: 0 };

export function createAdminService({
  identity,
  audit,
  financials,
  userCreation,
  now = () => new Date(),
}: AdminServiceDependencies) {
  async function enrichWithRisk(users: readonly AdminUser[]): Promise<AdminUserRisk[]> {
    const profiles = await financials.getFinancials(users.map((user) => user.id));
    const observedAt = now();
    return users.map((user) => {
      const profile = profiles.get(user.id) ?? EMPTY_FINANCIAL_PROFILE;
      const suspicion = assessSuspicion(
        {
          ...profile,
          banned: user.banned,
          emailVerified: user.emailVerified,
          accountCreatedAt: user.createdAt,
        },
        observedAt,
      );
      return { ...user, ...profile, riskLevel: suspicion.level, suspicion };
    });
  }

  return {
    async listUsers(
      actor: AdminActor,
      input: ListAdminUsersInput,
    ): Promise<ListAdminUsersRiskResult> {
      assertAdminActor(actor);
      const result = await identity.listUsers(input);
      return { users: await enrichWithRisk(result.users), total: result.total };
    },
    async createUser(actor: AdminActor, input: CreateAdminUserInput): Promise<AdminUserRisk> {
      assertAdminActor(actor);
      const occurredAt = now();
      if (userCreation) {
        return await userCreation.createUserWithAudit({ actor, input, occurredAt });
      }
      if (!identity.createUser) {
        throw new AdminServiceError(
          "ADMIN_ATOMIC_CREATE_REQUIRED",
          "This identity adapter requires an atomic user-creation port",
        );
      }
      const user = await identity.createUser(input);
      await audit.record({
        action: "admin.user.created",
        actorId: actor.id,
        targetId: user.id,
        metadata: { role: user.role },
        occurredAt,
      });
      return (await enrichWithRisk([user]))[0]!;
    },
    async changeRole(actor: AdminActor, targetId: string, role: AdminUserRole) {
      assertAdminActor(actor);
      const target = await identity.getUser(targetId);
      if (!target) throw new AdminServiceError("ADMIN_USER_NOT_FOUND", "User not found");
      const adminCount =
        target.role === "admin" && role !== "admin" ? await identity.countAdmins() : 2;
      assertCanChangeRole(actor, target, role, adminCount);
      await identity.changeRole(targetId, role);
      await audit.record({
        action: "admin.user.role_changed",
        actorId: actor.id,
        targetId,
        metadata: { previousRole: target.role, role },
        occurredAt: now(),
      });
      return { id: targetId, role };
    },
    async setBanned(actor: AdminActor, targetId: string, banned: boolean, reason?: string) {
      assertAdminActor(actor);
      const target = await identity.getUser(targetId);
      if (!target) throw new AdminServiceError("ADMIN_USER_NOT_FOUND", "User not found");
      assertCanChangeBan(actor, target);
      await identity.setBanned(targetId, banned, reason);
      await audit.record({
        action: "admin.user.ban_changed",
        actorId: actor.id,
        targetId,
        metadata: { banned, reason: reason ?? null },
        occurredAt: now(),
      });
      return { id: targetId, banned };
    },
  };
}

export type AdminService = ReturnType<typeof createAdminService>;
