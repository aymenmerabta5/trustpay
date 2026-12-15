"use client";
import type * as React from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { cn } from "@/lib/utils";
import { useSurfaceTranslations } from "@/lib/translations";
import type { FormattedAgentError } from "../models";
import { AgentAssistantHeader } from "./agent-assistant-header";
import { AgentComposer } from "./agent-composer";
import { AgentTranscript, type AgentMessage } from "./agent-transcript";
import { AgentWelcome } from "./agent-welcome";

export function AgentChatPanel({
  open,
  busy,
  streaming,
  messages,
  error,
  input,
  inputRef,
  onMinimize,
  onInputChange,
  onSend,
  onSelectPrompt,
}: {
  open: boolean;
  busy: boolean;
  streaming: boolean;
  messages: readonly AgentMessage[];
  error: FormattedAgentError | null;
  input: string;
  inputRef: React.RefObject<HTMLInputElement | null>;
  onMinimize(): void;
  onInputChange(input: string): void;
  onSend(): void;
  onSelectPrompt(prompt: string): void;
}): React.JSX.Element {
  const t = useSurfaceTranslations("agent");
  return (
    <section
      id="agent-assistant-panel"
      role="dialog"
      aria-label={t("title")}
      aria-hidden={!open}
      inert={!open}
      className={cn(
        "fixed end-4 bottom-20 z-[var(--layer-popover)] flex h-[min(25rem,calc(100dvh-7rem))] w-[min(21rem,calc(100vw-2rem))] origin-bottom flex-col overflow-hidden rounded-lg border border-border bg-card text-card-foreground shadow-popover transition-[opacity,transform] duration-200 ease-out sm:end-6 sm:bottom-24",
        open
          ? "translate-y-0 scale-100 opacity-100"
          : "pointer-events-none translate-y-2 scale-95 opacity-0",
        "motion-reduce:transition-none",
      )}
    >
      <AgentAssistantHeader busy={busy} onMinimize={onMinimize} />
      <AgentTranscript
        compact
        className="min-h-0 flex-1"
        messages={messages}
        streaming={streaming}
        empty={<AgentWelcome busy={busy} onSelectPrompt={onSelectPrompt} compact />}
      />
      {error ? (
        <div className="px-2.5 pb-2.5">
          <Alert variant="destructive" className="px-2.5 py-2">
            <AlertTitle className="text-xs">{t(`errors.${error.kind}.title`)}</AlertTitle>
            <AlertDescription className="text-[11px] leading-4">
              {t(`errors.${error.kind}.description`)}
            </AlertDescription>
          </Alert>
        </div>
      ) : null}
      <AgentComposer
        compact
        busy={busy}
        input={input}
        inputRef={inputRef}
        onInputChange={onInputChange}
        onSend={onSend}
      />
    </section>
  );
}
