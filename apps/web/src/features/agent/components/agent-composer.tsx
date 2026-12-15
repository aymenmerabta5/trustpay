"use client";
import type * as React from "react";
import { ArrowUp, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { cn } from "@/lib/utils";
import { useSurfaceTranslations } from "@/lib/translations";

/** Message composer shared by the agent page and the floating assistant. */
export function AgentComposer({
  busy,
  input,
  inputRef,
  onInputChange,
  onSend,
  compact = false,
}: {
  busy: boolean;
  input: string;
  inputRef?: React.RefObject<HTMLInputElement | null>;
  onInputChange(input: string): void;
  onSend(): void;
  compact?: boolean;
}): React.JSX.Element {
  const t = useSurfaceTranslations("agent");
  return (
    <form
      className={cn("border-t border-border bg-card", compact ? "p-2.5" : "p-3 sm:p-4")}
      onSubmit={(event) => {
        event.preventDefault();
        onSend();
      }}
    >
      <InputGroup className="rounded-md border-border bg-background shadow-none focus-within:border-brand/40 focus-within:ring-brand/15 focus-within:ring-offset-0">
        <InputGroupInput
          ref={inputRef}
          value={input}
          onChange={(event) => onInputChange(event.target.value)}
          placeholder={busy ? t("workingPlaceholder") : t("messagePlaceholder")}
          aria-label={t("messageLabel")}
          autoComplete="off"
          disabled={busy}
          className={cn("pe-1 text-sm", compact ? "h-9" : "h-10")}
        />
        <InputGroupAddon className="pe-1.5">
          <Button
            type="submit"
            size="icon"
            aria-label={busy ? t("working") : t("send")}
            className={cn("rounded-md", compact ? "size-7" : "size-8")}
            disabled={busy || !input.trim()}
          >
            {busy ? <Loader2 className="animate-spin" aria-hidden /> : <ArrowUp aria-hidden />}
          </Button>
        </InputGroupAddon>
      </InputGroup>
    </form>
  );
}
