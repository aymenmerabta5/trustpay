"use client";

import type * as React from "react";
import {
  LayoutDashboard,
  UserRound,
  Bell,
  Settings2,
  ShieldCheck,
  ShieldAlert,
} from "lucide-react";
import { useSurfaceTranslations } from "@/lib/translations";
import type { WorkspaceIdentity } from "./workspace-identity";
import { WorkspaceIdentityStatus } from "./workspace-identity-status";
import { WorkspaceNavLink } from "./workspace-nav-link";

import { WORKSPACE_NAVIGATION, isCurrentPath } from "@/features/app-shell/navigation-model";
import { TrustpayNavigation } from "@/features/trustpay-shell/components/navigation-links";

const ICONS = {
  dashboard: LayoutDashboard,
  profile: UserRound,
  notifications: Bell,
  risk: ShieldAlert,
  settings: Settings2,
  admin: ShieldCheck,
} as const;

export function WorkspaceNavigation({
  pathname,
  identity,
  onNavigate,
}: {
  pathname: string;
  identity: WorkspaceIdentity;
  onNavigate?: () => void;
}): React.JSX.Element {
  const t = useSurfaceTranslations("header");
  if (identity.status !== "authenticated") return <WorkspaceIdentityStatus identity={identity} />;
  const isAdmin = identity.user.role === "admin" || identity.user.role === "superAdmin";
  // `/risk` mirrors the route guard's `agent:read` grant (safety RBAC).
  const isRiskStaff =
    identity.user.role === "analyst" || identity.user.role === "auditor" || isAdmin;
  const visibleItems = WORKSPACE_NAVIGATION.filter(
    (item) => (item.label !== "admin" || isAdmin) && (item.label !== "risk" || isRiskStaff),
  );
  const workspaceItems = visibleItems.filter((item) => item.label !== "admin");
  const adminItem = visibleItems.find((item) => item.label === "admin");

  return (
    <nav aria-label={t("primaryNavigation")} className="flex flex-col gap-1">
      {workspaceItems.map(({ path, label, match }) => (
        <WorkspaceNavLink
          key={path}
          href={path}
          label={t(label)}
          icon={ICONS[label]}
          active={isCurrentPath(pathname, path, match)}
          onNavigate={onNavigate}
        />
      ))}
      {isAdmin && adminItem ? (
        <div className="mt-2 border-t border-sidebar-border/70 pt-2">
          <WorkspaceNavLink
            href={adminItem.path}
            label={t(adminItem.label)}
            icon={ICONS.admin}
            active={isCurrentPath(pathname, adminItem.path, adminItem.match)}
            onNavigate={onNavigate}
          />
        </div>
      ) : null}
      <TrustpayNavigation pathname={pathname} onNavigate={onNavigate} />
    </nav>
  );
}
