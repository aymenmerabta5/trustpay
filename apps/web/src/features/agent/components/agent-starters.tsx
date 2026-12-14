"use client";
import type * as React from "react";
import { Compass, Send, Store, ShieldAlert } from "lucide-react";
import { useSurfaceTranslations } from "@/lib/translations";
import { AGENT_STARTER_TOPICS, type AgentStarterId } from "../models";

const STARTER_ICONS: Record<AgentStarterId, React.ComponentType<{ className?: string }>> = {
  tour: Compass,
  walletTransfers: Send,
  merchantLinks: Store,
  disputesRisk: ShieldAlert,
};

export function AgentStarters({
  busy,
  onSelectPrompt,
}: {
  busy: boolean;
  onSelectPrompt(prompt: string): void;
}): React.JSX.Element {
  const t = useSurfaceTranslations("agent");
  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs font-medium text-muted-foreground">{t("startersLabel")}</p>
      <div className="grid gap-2.5 sm:grid-cols-2">
        {AGENT_STARTER_TOPICS.map(({ id }) => {
          const Icon = STARTER_ICONS[id];
          const prompt = t(`starters.${id}.prompt`);
          return (
            <button
              key={id}
              type="button"
              disabled={busy}
              onClick={() => onSelectPrompt(prompt)}
              className="group flex items-start gap-3 rounded-lg border bg-card p-3.5 text-start transition-colors hover:border-foreground/25 hover:bg-accent/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50"
            >
              <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground group-hover:text-foreground">
                <Icon className="size-4" aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium leading-5 text-foreground">
                  {t(`starters.${id}.title`)}
                </span>
                <span className="mt-1 block text-xs leading-4 text-muted-foreground">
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
