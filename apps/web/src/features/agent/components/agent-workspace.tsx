"use client";
import type * as React from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useSurfaceTranslations } from "@/lib/translations";
import type { useAgentConversation } from "../use-agent-conversation";
import { AgentHeader } from "./agent-header";
import { AgentPrompt } from "./agent-prompt";
import { AgentQuickLinks } from "./agent-quick-links";
import { AgentStarters } from "./agent-starters";
import { AgentTranscript } from "./agent-transcript";

export function AgentWorkspace({
  messages,
  hasMessages,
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
    <main className="mx-auto w-full max-w-6xl px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
      <div className="flex min-w-0 flex-col gap-7">
        <AgentHeader />
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_280px] lg:items-start">
          <Card className="min-w-0">
            <CardHeader>
              <CardTitle as="h2">{t("conversationTitle")}</CardTitle>
              <CardDescription className="max-w-[60ch]">
                {t("conversationDescription")}
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              {!hasMessages ? <AgentStarters busy={busy} onSelectPrompt={sendPrompt} /> : null}
              <AgentTranscript messages={messages} streaming={streaming} />
              <AgentPrompt busy={busy} input={input} onInputChange={setInput} onSend={submit} />
              {error ? (
                <Alert variant="destructive">
                  <AlertTitle>{t(`errors.${error.kind}.title`)}</AlertTitle>
                  <AlertDescription className="text-xs">
                    {t(`errors.${error.kind}.description`)}
                  </AlertDescription>
                </Alert>
              ) : null}
            </CardContent>
          </Card>
          <aside className="flex flex-col gap-4">
            <AgentQuickLinks />
          </aside>
        </div>
      </div>
    </main>
  );
}
