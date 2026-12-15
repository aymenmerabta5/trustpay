"use client";
import type * as React from "react";
import { MessageCircle, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useSurfaceTranslations } from "@/lib/translations";

export function AgentLauncher({
  open,
  busy,
  launcherRef,
  onToggle,
}: {
  open: boolean;
  busy: boolean;
  launcherRef: React.RefObject<HTMLButtonElement | null>;
  onToggle(): void;
}): React.JSX.Element {
  const t = useSurfaceTranslations("agent");
  return (
    <Button
      ref={launcherRef}
      type="button"
      size="icon"
      aria-label={open ? t("closeAssistant") : t("openAssistant")}
      aria-expanded={open}
      aria-controls="agent-assistant-panel"
      onClick={onToggle}
      className={cn(
        "fixed end-4 bottom-4 z-[var(--layer-overlay)] size-12 rounded-full border border-brand/40 bg-brand text-brand-foreground shadow-popover transition-colors hover:bg-brand/90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background sm:end-6 sm:bottom-6",
        "[&_svg]:size-5",
      )}
    >
      {open ? <X aria-hidden /> : <MessageCircle aria-hidden />}
      {busy ? (
        <span
          aria-hidden
          className="absolute -end-0.5 -top-0.5 size-2 border border-background bg-warning"
        />
      ) : null}
    </Button>
  );
}
