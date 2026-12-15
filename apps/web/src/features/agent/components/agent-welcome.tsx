"use client";
import type * as React from "react";
import { cn } from "@/lib/utils";
import { useSurfaceTranslations } from "@/lib/translations";
import { AgentStarters } from "./agent-starters";

/**
 * Empty-conversation state: a short introduction followed by a topic index.
 * Feature links live in the page's own column, not inside the welcome.
 */
export function AgentWelcome({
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
    <div
      className={cn(
        "flex w-full flex-col",
        compact ? "gap-3 py-0.5" : "mx-auto max-w-2xl gap-7 py-2",
      )}
    >
      <div className={cn("flex flex-col", compact ? "gap-1" : "gap-2")}>
        <h2
          className={cn(
            "text-balance font-semibold tracking-tight",
            compact ? "text-sm leading-5" : "text-xl sm:text-2xl",
          )}
        >
          {t("empty")}
        </h2>
        {compact ? null : (
          <p className="max-w-[52ch] text-pretty text-[13px] leading-6 text-muted-foreground sm:text-sm">
            {t("emptyDescription")}
          </p>
        )}
      </div>
      <AgentStarters busy={busy} onSelectPrompt={onSelectPrompt} compact={compact} />
    </div>
  );
}
