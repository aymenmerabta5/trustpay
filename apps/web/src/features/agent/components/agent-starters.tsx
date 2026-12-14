"use client";
import type * as React from "react";
import { Compass, Send, Store, ShieldAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import { useSurfaceTranslations } from "@/lib/translations";
import { AGENT_STARTER_TOPICS, type AgentStarterId } from "../models";

const STARTER_ICONS: Record<AgentStarterId, React.ComponentType<{ className?: string }>> = {
  tour: Compass,
  walletTransfers: Send,
  merchantLinks: Store,
  disputesRisk: ShieldAlert,
};

/** Suggested questions that fill the composer with a ready-made prompt. */
export function AgentStarters({
  busy,
  onSelectPrompt,
  compact = false,
}: {
  busy: boolean;
  onSelectPrompt(prompt: string): void;
  compact?: boolean;
}): React.JSX.Element {
  const t = useSurfaceTranslations("agent");
  return (
    <div className="flex w-full flex-col gap-2.5">
      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground/80">
        {t("startersLabel")}
      </p>
      <div className={cn("grid gap-2", compact ? "grid-cols-1" : "grid-cols-2")}>
        {AGENT_STARTER_TOPICS.map(({ id }) => {
          const Icon = STARTER_ICONS[id];
          const prompt = t(`starters.${id}.prompt`);
          return (
            <button
              key={id}
              type="button"
              disabled={busy}
              onClick={() => onSelectPrompt(prompt)}
              className="group flex items-start gap-2.5 rounded-xl border border-border/70 bg-card px-3 py-2.5 text-start transition-colors hover:border-brand/30 hover:bg-brand-soft/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card disabled:pointer-events-none disabled:opacity-50 sm:gap-3"
            >
              <span
                className={cn(
                  "mt-0.5 size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground transition-colors group-hover:bg-brand-soft group-hover:text-brand",
                  compact ? "flex" : "hidden sm:flex",
                )}
              >
                <Icon className="size-4" aria-hidden />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-medium leading-5 text-foreground">
                  {t(`starters.${id}.title`)}
                </span>
                <span
                  className={cn(
                    "mt-0.5 text-xs leading-5 text-muted-foreground",
                    compact ? "block" : "hidden sm:block",
                  )}
                >
                  {t(`starters.${id}.description`)}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
