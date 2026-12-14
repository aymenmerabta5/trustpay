"use client";
import { useAppForm, useStore } from "@/components/ui/form";
import { useAgentSession } from "./queries";
import { sendAgentPrompt } from "./mutations";
import { formatAgentError } from "./models";

export function useAgentConversation() {
  const agent = useAgentSession();
  const busy = agent.status === "submitted" || agent.status === "streaming";

  const dispatchPrompt = async (text: string): Promise<void> => {
    const trimmed = text.trim();
    if (!trimmed || busy) return;
    try {
      await sendAgentPrompt(agent, trimmed);
    } catch {
      /* The Agent SDK owns the stream error shown by the feature. */
    }
  };

  const form = useAppForm({
    defaultValues: { input: "" },
    onSubmit: async ({ value }): Promise<void> => {
      if (!value.input.trim() || busy) return;
      const text = value.input;
      form.reset();
      await dispatchPrompt(text);
    },
  });

  const input = useStore(form.store, (state) => state.values.input);
  const setInput = (value: string): void => {
    form.setFieldValue("input", value);
  };

  return {
    input,
    setInput,
    submit: () => {
      void form.handleSubmit();
    },
    sendPrompt: (prompt: string) => {
      void dispatchPrompt(prompt);
    },
    busy,
    messages: agent.data.messages,
    hasMessages: agent.data.messages.length > 0,
    streaming: agent.status === "streaming",
    error: agent.error ? formatAgentError(agent.error) : null,
  };
}
