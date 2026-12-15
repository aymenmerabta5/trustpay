"use client";
import type * as React from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { cn } from "@/lib/utils";
import { useSurfaceTranslations } from "@/lib/translations";
import type { useAgentConversation } from "../use-agent-conversation";
import { AgentComposer } from "./agent-composer";
import { AgentHeader } from "./agent-header";
import { AgentQuickLinks } from "./agent-quick-links";
import { AgentTranscript } from "./agent-transcript";
import { AgentWelcome } from "./agent-welcome";

export function AgentWorkspace({
  messages,
  streaming,
  busy,
  error,
  input,
  setInput,
  submit,
  sendPrompt,
}: ReturnType<typeof useAgentConversation>): React.JSX.Element {
  const t = useSurfaceTranslations("agent");
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-5 py-8 sm:px-8 lg:h-[calc(100svh-5.25rem)] lg:overflow-hidden lg:px-10 lg:py-10">
      <AgentHeader />
      <div className="grid items-start gap-8 lg:min-h-0 lg:flex-1 lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-stretch xl:grid-cols-[minmax(0,1fr)_18rem]">
        <section className="flex h-[calc(100svh-22rem)] min-h-[24rem] flex-col overflow-hidden rounded-lg border border-border bg-card lg:h-auto lg:min-h-0">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3 sm:px-5">
            <h2 className="truncate text-sm font-semibold leading-5">{t("conversationTitle")}</h2>
            <span
              role="status"
              className="flex shrink-0 items-center gap-2 font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground"
            >
              <span aria-hidden className={cn("size-1.5", busy ? "bg-warning" : "bg-success")} />
              {busy ? t("statusThinking") : t("statusOnline")}
            </span>
          </div>
          <AgentTranscript
            className="min-h-0 flex-1"
            messages={messages}
            streaming={streaming}
            empty={<AgentWelcome busy={busy} onSelectPrompt={sendPrompt} showQuickLinks={false} />}
          />
          {error ? (
            <div className="border-t border-border px-3 py-2.5">
              <Alert variant="destructive" className="px-3 py-2">
                <AlertTitle className="text-xs">{t(`errors.${error.kind}.title`)}</AlertTitle>
                <AlertDescription className="text-xs leading-5">
                  {t(`errors.${error.kind}.description`)}
                </AlertDescription>
              </Alert>
            </div>
          ) : null}
          <AgentComposer busy={busy} input={input} onInputChange={setInput} onSend={submit} />
        </section>
        <aside className="flex flex-col gap-6 lg:min-h-0 lg:overflow-y-auto">
          <AgentQuickLinks />
          <p className="border-t border-border pt-3 text-xs leading-5 text-muted-foreground">
            {t("conversationDescription")}
          </p>
        </aside>
      </div>
    </main>
  );
}
