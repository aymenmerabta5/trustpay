"use client";
import type * as React from "react";
import { Sparkles } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card } from "@/components/ui/card";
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
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-5 py-8 sm:px-8 lg:h-[calc(100svh-5.25rem)] lg:overflow-hidden lg:px-10 lg:py-10">
      <AgentHeader />
      <div className="grid items-start gap-6 lg:min-h-0 lg:flex-1 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-stretch xl:grid-cols-[minmax(0,1fr)_21rem]">
        <Card className="flex h-[calc(100svh-23rem)] min-h-[26rem] flex-col overflow-hidden rounded-2xl border-border/80 shadow-surface lg:h-auto lg:min-h-0">
          <div className="flex items-center justify-between gap-3 border-b border-border/60 px-4 py-3 sm:px-5">
            <div className="flex min-w-0 items-center gap-2.5">
              <span
                aria-hidden
                className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand"
              >
                <Sparkles className="size-3.5" />
              </span>
              <p className="truncate text-sm font-semibold leading-5">{t("conversationTitle")}</p>
            </div>
            <span
              role="status"
              className="flex shrink-0 items-center gap-1.5 rounded-full bg-muted/60 px-2.5 py-1 text-[11px] font-medium text-muted-foreground"
            >
              <span
                aria-hidden
                className={cn("size-1.5 rounded-full", busy ? "bg-warning" : "bg-success")}
              />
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
            <div className="border-t border-border/60 px-3 py-2">
              <Alert variant="destructive" className="px-3 py-2">
                <AlertTitle className="text-xs">{t(`errors.${error.kind}.title`)}</AlertTitle>
                <AlertDescription className="text-xs leading-5">
                  {t(`errors.${error.kind}.description`)}
                </AlertDescription>
              </Alert>
            </div>
          ) : null}
          <AgentComposer busy={busy} input={input} onInputChange={setInput} onSend={submit} />
        </Card>
        <aside className="flex flex-col gap-4 lg:min-h-0 lg:overflow-y-auto">
          <AgentQuickLinks />
        </aside>
      </div>
    </main>
  );
}
