"use client";
import type * as React from "react";
import { ArrowUp, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { useSurfaceTranslations } from "@/lib/translations";

/** Message composer shared by the agent page and the floating assistant. */
export function AgentComposer({
  busy,
  input,
  inputRef,
  onInputChange,
  onSend,
}: {
  busy: boolean;
  input: string;
  inputRef?: React.RefObject<HTMLInputElement | null>;
  onInputChange(input: string): void;
  onSend(): void;
}): React.JSX.Element {
  const t = useSurfaceTranslations("agent");
  return (
    <form
      className="border-t border-border bg-card p-3 sm:p-4"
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
          className="h-10 pe-1 text-sm"
        />
        <InputGroupAddon className="pe-1.5">
          <Button
            type="submit"
            size="icon"
            aria-label={busy ? t("working") : t("send")}
            className="size-8 rounded-md"
            disabled={busy || !input.trim()}
          >
            {busy ? <Loader2 className="animate-spin" aria-hidden /> : <ArrowUp aria-hidden />}
          </Button>
        </InputGroupAddon>
      </InputGroup>
    </form>
  );
}
