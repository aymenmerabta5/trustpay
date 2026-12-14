"use client";

import type * as React from "react";
import { ChevronDown } from "lucide-react";
import { useTranslations } from "next-intl";
import { ArchitectureStatus } from "./architecture-status";
import { ModulesCard } from "./modules-card";
import type { DashboardUser } from "../types";

export function SetupGuide({
  user,
}: {
  user: DashboardUser | null | undefined;
}): React.JSX.Element {
  const t = useTranslations("dashboard");
  return (
    <details
      id="project-guide"
      className="group scroll-mt-24 rounded-lg border border-border bg-card shadow-surface"
    >
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 rounded-lg p-6 text-base font-semibold tracking-tight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        {t("header.setupGuide")}
        <ChevronDown
          className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
          aria-hidden
        />
      </summary>
      <div className="space-y-7 border-t border-border p-6 sm:p-8">
        <ArchitectureStatus user={user} />
        <ModulesCard />
      </div>
    </details>
  );
}
