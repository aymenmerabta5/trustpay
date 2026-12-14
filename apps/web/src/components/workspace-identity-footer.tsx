"use client";

import type * as React from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { useSurfaceTranslations } from "@/lib/translations";
import type { WorkspaceIdentity } from "./workspace-identity";

function initialsOf(name: string | null | undefined, email: string | null | undefined): string {
  const source = (name ?? email ?? "U").trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  return source.slice(0, 2).toUpperCase();
}

/** Pinned identity footer for the workspace sidebar and its mobile sheet. */
export function WorkspaceIdentityFooter({
  identity,
}: {
  identity: WorkspaceIdentity;
}): React.JSX.Element | null {
  const t = useSurfaceTranslations("header");
  if (identity.status !== "pending" && identity.status !== "authenticated") return null;

  return (
    <div className="border-t border-sidebar-border/70 p-3">
      {identity.status === "pending" ? (
        <div aria-hidden className="flex items-center gap-3 px-2 py-2">
          <Skeleton className="size-9 shrink-0 rounded-full" />
          <div className="min-w-0 flex-1 space-y-1.5">
            <Skeleton className="h-3.5 w-28" />
            <Skeleton className="h-3 w-36" />
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-3 rounded-lg bg-sidebar-accent/40 px-3 py-2.5">
          <span
            aria-hidden
            className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-soft text-xs font-semibold text-brand ring-1 ring-brand/20"
          >
            {initialsOf(identity.user.name, identity.user.email)}
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">
              {identity.user.name ?? t("fallbackUser")}
            </p>
            <p className="truncate text-xs text-muted-foreground">{identity.user.email}</p>
          </div>
        </div>
      )}
    </div>
  );
}
