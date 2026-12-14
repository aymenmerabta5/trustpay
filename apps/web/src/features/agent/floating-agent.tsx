"use client";
import type * as React from "react";
import { AgentChatPanel } from "./components/agent-chat-panel";
import { AgentLauncher } from "./components/agent-launcher";
import { useAgentAssistant } from "./use-agent-assistant";

/**
 * Compact TrustPay Guide: a floating launcher on the dashboard that expands
 * into a chat window without leaving the page.
 */
export function FloatingAgent(): React.JSX.Element {
  const assistant = useAgentAssistant();
  return (
    <>
      <AgentChatPanel
        open={assistant.open}
        busy={assistant.busy}
        streaming={assistant.streaming}
        messages={assistant.messages}
        error={assistant.error}
        input={assistant.input}
        inputRef={assistant.inputRef}
        onMinimize={assistant.minimize}
        onInputChange={assistant.setInput}
        onSend={assistant.submit}
        onSelectPrompt={assistant.sendPrompt}
      />
      <AgentLauncher
        open={assistant.open}
        busy={assistant.busy}
        launcherRef={assistant.launcherRef}
        onToggle={assistant.toggle}
      />
    </>
  );
}
