import "server-only";
import type {
  admin as adminCapability,
  identity as identityCapability,
  notifications as notificationCapability,
} from "@repo/services";
type AdminActor = adminCapability.AdminActor;
type AdminService = adminCapability.AdminService;
type IdentityActor = identityCapability.IdentityActor;
type IdentityService = identityCapability.IdentityService;
type IdentitySession = identityCapability.IdentitySession;
type Organization = identityCapability.Organization;
type OrganizationInvitation = identityCapability.OrganizationInvitation;
type OrganizationMembership = identityCapability.OrganizationMembership;
type OrganizationTeam = identityCapability.OrganizationTeam;
type TeamMembership = identityCapability.TeamMembership;
type NotificationActor = notificationCapability.NotificationActor;
type NotificationDeviceRegistration = notificationCapability.NotificationDeviceRegistration;
type NotificationRecord = notificationCapability.NotificationRecord;
type NotificationService = notificationCapability.NotificationService;

import { RequestApplicationError } from "./errors";
import type { CurrentRequestDto, RequestPrincipal } from "./types";

export interface RequestApplicationDependencies {
  readonly principal: RequestPrincipal | null;
  readonly rateLimit: (key: string, limit: number, windowMs: number) => Promise<void>;
  readonly admin: AdminService;
  readonly identity: IdentityService;
  readonly notifications: NotificationService;
}

function requireActivePrincipal(principal: RequestPrincipal | null): RequestPrincipal {
  if (!principal)
    throw new RequestApplicationError("APPLICATION_UNAUTHENTICATED", "Authentication is required");
  if (principal.banned)
    throw new RequestApplicationError("APPLICATION_ACCOUNT_SUSPENDED", "Account suspended");
  return principal;
}

function requireAdminPrincipal(principal: RequestPrincipal): RequestPrincipal {
  if (principal.role !== "admin" && principal.role !== "superAdmin") {
    throw new RequestApplicationError(
      "APPLICATION_ADMIN_REQUIRED",
      "Administrator access is required",
    );
  }
  return principal;
}

function adminActor(principal: RequestPrincipal): AdminActor {
  return {
    id: principal.identityUserId,
    role: principal.role === "admin" || principal.role === "superAdmin" ? "admin" : "user",
    banned: principal.banned,
  };
}

function identityActor(principal: RequestPrincipal): IdentityActor {
  return {
    userId: principal.userId,
    sessionId: principal.sessionId,
    email: principal.email,
    emailVerified: principal.emailVerified,
    authenticatedAt: principal.authenticatedAt,
    activeOrganizationId: principal.activeOrganizationId,
    activeTeamId: principal.activeTeamId,
  };
}

function notificationActor(principal: RequestPrincipal): NotificationActor {
  return { userId: principal.userId };
}

function toIdentitySessionDto(value: IdentitySession) {
  return {
    ...value,
    createdAt: value.createdAt.toISOString(),
    authenticatedAt: value.authenticatedAt.toISOString(),
    expiresAt: value.expiresAt.toISOString(),
    revokedAt: value.revokedAt?.toISOString() ?? null,
    activeOrganizationId: value.activeOrganizationId ?? null,
    activeTeamId: value.activeTeamId ?? null,
  };
}
function toOrganizationDto(value: Organization) {
  return {
    ...value,
    createdAt: value.createdAt.toISOString(),
    updatedAt: value.updatedAt.toISOString(),
  };
}
function toOrganizationMembershipDto(value: OrganizationMembership) {
  return {
    ...value,
    createdAt: value.createdAt.toISOString(),
    updatedAt: value.updatedAt.toISOString(),
  };
}
function toOrganizationInvitationDto(value: OrganizationInvitation) {
  return {
    ...value,
    expiresAt: value.expiresAt.toISOString(),
    createdAt: value.createdAt.toISOString(),
    updatedAt: value.updatedAt.toISOString(),
  };
}
function toOrganizationTeamDto(value: OrganizationTeam) {
  return {
    ...value,
    createdAt: value.createdAt.toISOString(),
    updatedAt: value.updatedAt.toISOString(),
  };
}
function toTeamMembershipDto(value: TeamMembership) {
  return { ...value, createdAt: value.createdAt.toISOString() };
}

function toNotificationDto(value: NotificationRecord) {
  return {
    id: value.id,
    kind: value.kind,
    title: value.title,
    body: value.body,
    href: value.href,
    data: value.data,
    createdAt: value.createdAt.toISOString(),
    readAt: value.readAt?.toISOString() ?? null,
  };
}
function toNotificationDeviceDto(value: NotificationDeviceRegistration) {
  return {
    id: value.id,
    platform: value.platform,
    createdAt: value.createdAt.toISOString(),
    lastSeenAt: value.lastSeenAt.toISOString(),
    disabledAt: value.disabledAt?.toISOString() ?? null,
  };
}

export function createRequestApplication(dependencies: RequestApplicationDependencies) {
  return {
    principal: dependencies.principal,
    async me(): Promise<CurrentRequestDto> {
      const principal = dependencies.principal;
      return {
        user: principal
          ? {
              id: principal.userId,
              email: principal.email,
              name: principal.name,
              role: principal.role,
              banned: principal.banned,
            }
          : null,
        sessionId: principal?.sessionId ?? null,
        activeOrganizationId: principal?.activeOrganizationId ?? null,
        activeTeamId: principal?.activeTeamId ?? null,
      };
    },
    admin: {
      listUsers: async (input: Parameters<AdminService["listUsers"]>[1]) => {
        const principal = requireAdminPrincipal(requireActivePrincipal(dependencies.principal));
        await dependencies.rateLimit("admin:list:" + principal.userId, 20, 60_000);
        return await dependencies.admin.listUsers(adminActor(principal), input);
      },
      createUser: async (input: Parameters<AdminService["createUser"]>[1]) => {
        const principal = requireAdminPrincipal(requireActivePrincipal(dependencies.principal));
        await dependencies.rateLimit("admin:create:" + principal.userId, 20, 60_000);
        return await dependencies.admin.createUser(adminActor(principal), input);
      },
      changeRole: async (input: { userId: string; role: "user" | "admin" }) => {
        const principal = requireAdminPrincipal(requireActivePrincipal(dependencies.principal));
        await dependencies.rateLimit("admin:role:" + principal.userId, 20, 60_000);
        return await dependencies.admin.changeRole(adminActor(principal), input.userId, input.role);
      },
      setBanned: async (input: { userId: string; banned: boolean; reason?: string }) => {
        const principal = requireAdminPrincipal(requireActivePrincipal(dependencies.principal));
        await dependencies.rateLimit("admin:ban:" + principal.userId, 20, 60_000);
        return await dependencies.admin.setBanned(
          adminActor(principal),
          input.userId,
          input.banned,
          input.reason,
        );
      },
    },
    identity: {
      workspace: {
        snapshot: async () => {
          const principal = requireActivePrincipal(dependencies.principal);
          await dependencies.rateLimit("identity:workspace:" + principal.userId, 60, 60_000);
          const actor = identityActor(principal);
          const organizations = (await dependencies.identity.organizations.list(actor)).map(
            toOrganizationDto,
          );
          const organizationId = organizations.some(
            (organization) => organization.id === principal.activeOrganizationId,
          )
            ? principal.activeOrganizationId
            : (organizations[0]?.id ?? null);
          if (!organizationId) {
            return {
              organizations,
              organizationId: null,
              teams: [],
              members: [],
              invitations: [],
              teamId: null,
              teamMembers: [],
            };
          }
          const canReadInvitations = await dependencies.identity.organizations.hasPermission(
            actor,
            organizationId,
            "invitation:read",
          );
          const [teams, members, invitations] = await Promise.all([
            dependencies.identity.teams
              .list(actor, organizationId)
              .then((values) => values.map(toOrganizationTeamDto)),
            dependencies.identity.organizations
              .listMembers(actor, organizationId)
              .then((values) => values.map(toOrganizationMembershipDto)),
            canReadInvitations
              ? dependencies.identity.invitations
                  .list(actor, organizationId)
                  .then((values) => values.map(toOrganizationInvitationDto))
              : Promise.resolve([]),
          ]);
          const teamId = teams.some((team) => team.id === principal.activeTeamId)
            ? principal.activeTeamId
            : (teams[0]?.id ?? null);
          const teamMembers = teamId
            ? (await dependencies.identity.teams.listMembers(actor, organizationId, teamId)).map(
                toTeamMembershipDto,
              )
            : [];
          return {
            organizations,
            organizationId,
            teams,
            members,
            invitations,
            teamId,
            teamMembers,
          };
        },
      },
      sessions: {
        list: async () =>
          (
            await dependencies.identity.sessions.list(
              identityActor(requireActivePrincipal(dependencies.principal)),
            )
          ).map(toIdentitySessionDto),
        revoke: async (input: { sessionId: string }) => {
          const result = await dependencies.identity.sessions.revoke(
            identityActor(requireActivePrincipal(dependencies.principal)),
            input.sessionId,
          );
          return { ...result, value: toIdentitySessionDto(result.value) };
        },
        revokeOthers: async () =>
          await dependencies.identity.sessions.revokeOthers(
            identityActor(requireActivePrincipal(dependencies.principal)),
          ),
      },
      organizations: {
        list: async () =>
          (
            await dependencies.identity.organizations.list(
              identityActor(requireActivePrincipal(dependencies.principal)),
            )
          ).map(toOrganizationDto),
        create: async (input: { name: string; slug: string }) => {
          const result = await dependencies.identity.organizations.create(
            identityActor(requireActivePrincipal(dependencies.principal)),
            input,
          );
          return { ...result, organization: toOrganizationDto(result.organization) };
        },
        setActive: async (input: { organizationId: string }) =>
          await dependencies.identity.organizations.setActive(
            identityActor(requireActivePrincipal(dependencies.principal)),
            input.organizationId,
          ),
        listMembers: async (input: { organizationId: string }) =>
          (
            await dependencies.identity.organizations.listMembers(
              identityActor(requireActivePrincipal(dependencies.principal)),
              input.organizationId,
            )
          ).map(toOrganizationMembershipDto),
        changeMemberRole: async (
          input: Parameters<IdentityService["organizations"]["changeMemberRole"]>[1],
        ) => {
          const result = await dependencies.identity.organizations.changeMemberRole(
            identityActor(requireActivePrincipal(dependencies.principal)),
            input,
          );
          return { ...result, value: toOrganizationMembershipDto(result.value) };
        },
        removeMember: async (
          input: Parameters<IdentityService["organizations"]["removeMember"]>[1],
        ) =>
          await dependencies.identity.organizations.removeMember(
            identityActor(requireActivePrincipal(dependencies.principal)),
            input,
          ),
        hasPermission: async (input: {
          organizationId: string;
          permission: Parameters<IdentityService["organizations"]["hasPermission"]>[2];
        }) => ({
          allowed: await dependencies.identity.organizations.hasPermission(
            identityActor(requireActivePrincipal(dependencies.principal)),
            input.organizationId,
            input.permission,
          ),
        }),
      },
      invitations: {
        list: async (input: { organizationId: string }) =>
          (
            await dependencies.identity.invitations.list(
              identityActor(requireActivePrincipal(dependencies.principal)),
              input.organizationId,
            )
          ).map(toOrganizationInvitationDto),
        create: async (input: Parameters<IdentityService["invitations"]["create"]>[1]) => {
          const result = await dependencies.identity.invitations.create(
            identityActor(requireActivePrincipal(dependencies.principal)),
            input,
          );
          return { ...result, invitation: toOrganizationInvitationDto(result.invitation) };
        },
        cancel: async (input: { invitationId: string }) => {
          const result = await dependencies.identity.invitations.cancel(
            identityActor(requireActivePrincipal(dependencies.principal)),
            input.invitationId,
          );
          return { ...result, value: toOrganizationInvitationDto(result.value) };
        },
        accept: async (input: { invitationId: string }) => {
          const result = await dependencies.identity.invitations.accept(
            identityActor(requireActivePrincipal(dependencies.principal)),
            input.invitationId,
          );
          return { ...result, value: toOrganizationMembershipDto(result.value) };
        },
      },
      teams: {
        list: async (input: { organizationId: string }) =>
          (
            await dependencies.identity.teams.list(
              identityActor(requireActivePrincipal(dependencies.principal)),
              input.organizationId,
            )
          ).map(toOrganizationTeamDto),
        create: async (input: { organizationId: string; name: string }) => {
          const result = await dependencies.identity.teams.create(
            identityActor(requireActivePrincipal(dependencies.principal)),
            input.organizationId,
            input.name,
          );
          return { ...result, team: toOrganizationTeamDto(result.team) };
        },
        setActive: async (input: { organizationId: string; teamId: string }) =>
          await dependencies.identity.teams.setActive(
            identityActor(requireActivePrincipal(dependencies.principal)),
            input.organizationId,
            input.teamId,
          ),
        listMembers: async (input: { organizationId: string; teamId: string }) =>
          (
            await dependencies.identity.teams.listMembers(
              identityActor(requireActivePrincipal(dependencies.principal)),
              input.organizationId,
              input.teamId,
            )
          ).map(toTeamMembershipDto),
        addMember: async (input: Parameters<IdentityService["teams"]["addMember"]>[1]) => {
          const result = await dependencies.identity.teams.addMember(
            identityActor(requireActivePrincipal(dependencies.principal)),
            input,
          );
          return { ...result, value: toTeamMembershipDto(result.value) };
        },
        removeMember: async (input: Parameters<IdentityService["teams"]["removeMember"]>[1]) =>
          await dependencies.identity.teams.removeMember(
            identityActor(requireActivePrincipal(dependencies.principal)),
            input,
          ),
      },
    },
    notifications: {
      createSelf: async (input: Parameters<NotificationService["publish"]>[1]) =>
        toNotificationDto(
          await dependencies.notifications.publish(
            notificationActor(requireActivePrincipal(dependencies.principal)),
            input,
          ),
        ),
      listInbox: async (input: Parameters<NotificationService["listInbox"]>[1]) => {
        const page = await dependencies.notifications.listInbox(
          notificationActor(requireActivePrincipal(dependencies.principal)),
          input,
        );
        return { ...page, items: page.items.map(toNotificationDto) };
      },
      markRead: async (input: { notificationId: string }) => {
        const result = await dependencies.notifications.markRead(
          notificationActor(requireActivePrincipal(dependencies.principal)),
          input.notificationId,
        );
        return { ...result, value: toNotificationDto(result.value) };
      },
      registerDevice: async (input: Parameters<NotificationService["registerDevice"]>[1]) => {
        const result = await dependencies.notifications.registerDevice(
          notificationActor(requireActivePrincipal(dependencies.principal)),
          input,
        );
        return { ...result, value: toNotificationDeviceDto(result.value) };
      },
    },
  } as const;
}

export type RequestApplication = ReturnType<typeof createRequestApplication>;
