"use client";
import type * as React from "react";
import { Minus } from "lucide-react";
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
    <header className="flex items-center gap-3 border-b border-border bg-card px-3.5 py-2.5">
      <span aria-hidden className="size-2 shrink-0 bg-brand" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px] font-semibold leading-5">{t("title")}</p>
        <p
          role="status"
          className="mt-0.5 flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.1em] text-muted-foreground"
        >
          <span aria-hidden className={cn("size-1.5", busy ? "bg-warning" : "bg-success")} />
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
