"use client";
import type * as React from "react";
import { useTranslations } from "next-intl";
import { useSurfaceTranslations } from "@/lib/translations";
import { Header } from "@/components/header";
import { HeaderActions } from "@/components/header-actions";
import { WorkspaceSidebar } from "@/components/workspace-sidebar";
import { WorkspaceNavigationTrigger } from "@/components/workspace-navigation-trigger";
import { NotificationInboxBell } from "@/features/notifications/bell";
import { FloatingAgent } from "@/features/agent/floating-agent";
import { isCurrentPath, isTrustpaySectionLabel } from "./navigation-model";
import { useAppShell } from "./use-app-shell";

export function AppShell({ children }: { children: React.ReactNode }): React.JSX.Element {
  const { identity, pathname, section, onNavigate, onSignOut } = useAppShell();
  const t = useSurfaceTranslations("header");
  const tTrustpay = useTranslations("trustpay.nav");
  const workspace = section !== undefined;
  const title =
    section === undefined
      ? undefined
      : isTrustpaySectionLabel(section)
        ? tTrustpay(section)
        : t(section);
  const navigationProps = { pathname, identity };
  return (
    <div className="min-h-dvh">
      {workspace ? <WorkspaceSidebar {...navigationProps} /> : null}
      <div className={workspace ? "min-w-0 lg:ps-[232px]" : "min-w-0"}>
        <Header
          workspace={workspace}
          title={title}
          navigation={workspace ? <WorkspaceNavigationTrigger {...navigationProps} /> : undefined}
        >
          <HeaderActions
            identity={identity}
            onNavigate={onNavigate}
            onSignOut={onSignOut}
            notifications={<NotificationInboxBell />}
          />
        </Header>
        {children}
      </div>
      {identity.status === "authenticated" && !isCurrentPath(pathname, "/agent", "subtree") ? (
        <FloatingAgent />
      ) : null}
    </div>
  );
}
