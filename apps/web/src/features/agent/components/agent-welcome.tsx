"use client";
import type * as React from "react";
import { cn } from "@/lib/utils";
import { useSurfaceTranslations } from "@/lib/translations";
import { AgentQuickLinks } from "./agent-quick-links";
import { AgentStarters } from "./agent-starters";

/**
 * Empty-conversation state: a short introduction followed by a numbered
 * topic index. The page hides the quick links because it renders them in its
 * own side column.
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
        compact ? "gap-5 py-1" : "mx-auto max-w-2xl gap-7 py-2",
      )}
    >
      <div className="flex flex-col gap-2">
        <h2
          className={cn(
            "text-balance font-semibold tracking-tight",
            compact ? "text-base" : "text-xl sm:text-2xl",
          )}
        >
          {t("empty")}
        </h2>
        <p
          className={cn(
            "text-pretty text-muted-foreground",
            compact ? "text-xs leading-5" : "max-w-[52ch] text-[13px] leading-6 sm:text-sm",
          )}
        >
          {t("emptyDescription")}
        </p>
      </div>
      <AgentStarters busy={busy} onSelectPrompt={onSelectPrompt} compact={compact} />
      {showQuickLinks ? <AgentQuickLinks compact /> : null}
    </div>
  );
}
