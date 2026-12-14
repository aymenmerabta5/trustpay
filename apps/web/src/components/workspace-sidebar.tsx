"use client";

import type * as React from "react";
import { useSurfaceTranslations } from "@/lib/translations";
import { HeaderBrand } from "./header";
import type { WorkspaceIdentity } from "./workspace-identity";
import { WorkspaceIdentityFooter } from "./workspace-identity-footer";
import { WorkspaceNavigation } from "./workspace-navigation";

export function WorkspaceSidebar({
  pathname,
  identity,
}: {
  pathname: string;
  identity: WorkspaceIdentity;
}): React.JSX.Element {
  const t = useSurfaceTranslations("header");
  return (
    <aside className="fixed inset-y-0 start-0 z-[var(--layer-navigation)] hidden w-[232px] flex-col overflow-hidden border-e border-sidebar-border/70 bg-sidebar text-sidebar-foreground lg:flex">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-48 bg-[radial-gradient(ellipse_at_top,var(--brand-soft),transparent_70%)] opacity-70"
      />
      <div className="relative flex h-16 shrink-0 items-center border-b border-sidebar-border/70 px-5">
        <HeaderBrand />
      </div>
      <div className="relative flex-1 overflow-y-auto px-3 py-5">
        <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground/80">
          {t("workspace")}
        </p>
        <WorkspaceNavigation pathname={pathname} identity={identity} />
      </div>
      <div className="relative">
        <WorkspaceIdentityFooter identity={identity} />
      </div>
    </aside>
  );
}
