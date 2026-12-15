"use client";
import type * as React from "react";
import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { useSurfaceTranslations } from "@/lib/translations";
import { AGENT_STARTER_TOPICS } from "../models";

/** Suggested questions laid out as a numbered index instead of cards. */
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
      <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground sm:text-[11px]">
        {t("startersLabel")}
      </p>
      <div className="flex flex-col border-y border-border">
        {AGENT_STARTER_TOPICS.map(({ id }, index) => {
          const prompt = t(`starters.${id}.prompt`);
          return (
            <button
              key={id}
              type="button"
              disabled={busy}
              onClick={() => onSelectPrompt(prompt)}
              className={cn(
                "group grid items-start border-b border-border text-start transition-colors last:border-b-0 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset disabled:pointer-events-none disabled:opacity-50 motion-reduce:transition-none",
                compact
                  ? "grid-cols-[minmax(0,1fr)_auto] gap-2 py-2"
                  : "grid-cols-[1.75rem_minmax(0,1fr)_auto] gap-3 py-3",
              )}
            >
              {compact ? null : (
                <span
                  aria-hidden
                  className="pt-0.5 font-mono text-[10px] tabular-nums text-muted-foreground/70"
                >
                  {String(index + 1).padStart(2, "0")}
                </span>
              )}
              <span className="min-w-0">
                <span className="block text-sm font-medium leading-5 text-foreground">
                  {t(`starters.${id}.title`)}
                </span>
                <span
                  className={cn(
                    "mt-0.5 text-xs leading-5 text-muted-foreground",
                    compact ? "line-clamp-1" : "block max-w-[46ch]",
                  )}
                >
                  {t(`starters.${id}.description`)}
                </span>
              </span>
              <ArrowRight
                aria-hidden
                className="mt-0.5 size-3.5 shrink-0 text-muted-foreground/50 transition-transform group-hover:translate-x-0.5 rtl:-scale-x-100 motion-reduce:transition-none motion-reduce:group-hover:translate-x-0"
              />
            </button>
          );
        })}
      </div>
    </div>
  );
}
