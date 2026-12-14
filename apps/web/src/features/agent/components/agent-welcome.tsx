"use client";
import type * as React from "react";
import { Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { useSurfaceTranslations } from "@/lib/translations";
import { AgentQuickLinks } from "./agent-quick-links";
import { AgentStarters } from "./agent-starters";

/**
 * Empty-conversation state: a short welcome plus starter prompts. The page
 * hides the quick links because it renders them in its own side column.
 */
export function AgentWelcome({
  busy,
  onSelectPrompt,
  showQuickLinks = true,
  compact = false,
}: {
  busy: boolean;
  onSelectPrompt(prompt: string): void;
  showQuickLinks?: boolean;
  compact?: boolean;
}): React.JSX.Element {
  const t = useSurfaceTranslations("agent");
  return (
    <div
      className={cn(
        "flex w-full flex-col",
        compact ? "gap-4 py-1" : "mx-auto max-w-2xl items-center gap-4 py-1 sm:gap-5 sm:py-2",
      )}
    >
      <div
        className={cn(
          "flex flex-col gap-2.5",
          compact ? "items-start" : "items-center text-center",
        )}
      >
        <span
          aria-hidden
          className={cn(
            "flex items-center justify-center rounded-2xl bg-brand-soft text-brand ring-1 ring-brand/20",
            compact ? "size-9" : "size-10 sm:size-11",
          )}
        >
          <Sparkles className={compact ? "size-4" : "size-5"} />
        </span>
        <div className="flex flex-col gap-1.5">
          <p
            className={cn(
              "text-balance font-semibold tracking-tight",
              compact ? "text-sm" : "text-[17px] sm:text-lg",
            )}
          >
            {t("empty")}
          </p>
          <p
            className={cn(
              "text-muted-foreground",
              compact
                ? "text-xs leading-5"
                : "max-w-[46ch] text-[13px] leading-5 sm:text-sm sm:leading-6",
            )}
          >
            {t("emptyDescription")}
          </p>
        </div>
      </div>
      <AgentStarters busy={busy} onSelectPrompt={onSelectPrompt} compact={compact} />
      {showQuickLinks ? <AgentQuickLinks compact /> : null}
    </div>
  );
}
