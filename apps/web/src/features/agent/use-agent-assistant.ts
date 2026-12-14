"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAgentConversation } from "./use-agent-conversation";

/**
 * Disclosure, focus and keyboard state for the floating TrustPay Guide.
 * The conversation itself stays owned by `useAgentConversation`.
 */
export function useAgentAssistant() {
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const launcherRef = useRef<HTMLButtonElement>(null);
  const conversation = useAgentConversation();

  const toggle = useCallback(() => setOpen((value) => !value), []);
  const minimize = useCallback(() => setOpen(false), []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    const frame = requestAnimationFrame(() => inputRef.current?.focus());
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      cancelAnimationFrame(frame);
      launcherRef.current?.focus();
    };
  }, [open]);

  return { ...conversation, open, toggle, minimize, inputRef, launcherRef };
}
