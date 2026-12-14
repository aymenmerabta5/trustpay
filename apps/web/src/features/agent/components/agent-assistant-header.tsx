"use client";
import type * as React from "react";
import { Minus, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useSurfaceTranslations } from "@/lib/translations";

export function AgentAssistantHeader({
  busy,
  onMinimize,
}: {
  busy: boolean;
  onMinimize(): void;
}): React.JSX.Element {
  const t = useSurfaceTranslations("agent");
  return (
    <header className="flex items-center gap-2.5 border-b border-border/70 bg-muted/30 px-3 py-2">
      <span
        aria-hidden
        className="flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand ring-1 ring-brand/20"
      >
        <Sparkles className="size-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold leading-5">{t("title")}</p>
        <p
          role="status"
          className="flex items-center gap-1.5 text-[11px] leading-4 text-muted-foreground"
        >
          <span
            aria-hidden
            className={cn("size-1.5 rounded-full", busy ? "bg-warning" : "bg-success")}
          />
          {busy ? t("statusThinking") : t("statusOnline")}
        </p>
      </div>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-8"
        aria-label={t("minimizeAssistant")}
        onClick={onMinimize}
      >
        <Minus aria-hidden />
      </Button>
    </header>
  );
}
