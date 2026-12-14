"use client";
import type * as React from "react";
import { ShieldCheck, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { useSurfaceTranslations } from "@/lib/translations";

/**
 * Page heading for the guide workspace. The soft brand wash mirrors the
 * dashboard hero so the assistant reads as part of the same surface.
 */
export function AgentHeader(): React.JSX.Element {
  const t = useSurfaceTranslations("agent");
  return (
    <header className="relative overflow-hidden rounded-2xl border border-border bg-card shadow-surface">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,var(--brand-soft),transparent_60%)]"
      />
      <div className="relative flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-8">
        <div className="flex min-w-0 items-start gap-4">
          <span
            aria-hidden
            className="hidden size-12 shrink-0 items-center justify-center rounded-2xl bg-brand-soft text-brand ring-1 ring-brand/20 sm:flex"
          >
            <Sparkles className="size-5" />
          </span>
          <div className="min-w-0">
            <h1 className="text-balance text-2xl font-semibold tracking-tight sm:text-3xl">
              {t("title")}
            </h1>
            <p className="mt-1.5 max-w-[65ch] text-pretty text-sm leading-6 text-muted-foreground">
              {t("webDescription")}
            </p>
          </div>
        </div>
        <Badge
          variant="secondary"
          className="w-fit shrink-0 gap-1.5 bg-brand-soft text-brand ring-1 ring-brand/15"
        >
          <ShieldCheck aria-hidden />
          {t("simulatedBadge")}
        </Badge>
      </div>
    </header>
  );
}
