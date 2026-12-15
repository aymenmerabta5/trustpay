"use client";
import type * as React from "react";
import { ShieldCheck } from "lucide-react";
import { useSurfaceTranslations } from "@/lib/translations";

/**
 * Page masthead for the guide. A plain rule and editorial heading keep the
 * page closer to a product handbook than a marketing hero.
 */
export function AgentHeader(): React.JSX.Element {
  const t = useSurfaceTranslations("agent");
  return (
    <header className="flex flex-col gap-5 border-b border-border pb-6 sm:flex-row sm:items-end sm:justify-between sm:gap-8">
      <div className="min-w-0 max-w-2xl">
        <p className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
          <span aria-hidden className="inline-block size-1.5 bg-brand" />
          {t("durableBadge")}
        </p>
        <h1 className="mt-3 text-balance text-3xl font-semibold tracking-tight sm:text-4xl">
          {t("title")}
        </h1>
        <p className="mt-2 max-w-[58ch] text-pretty text-sm leading-6 text-muted-foreground">
          {t("webDescription")}
        </p>
      </div>
      <p className="flex shrink-0 items-center gap-2 text-xs leading-5 text-muted-foreground sm:pb-1">
        <ShieldCheck aria-hidden className="size-3.5 text-success" />
        {t("simulatedBadge")}
      </p>
    </header>
  );
}
