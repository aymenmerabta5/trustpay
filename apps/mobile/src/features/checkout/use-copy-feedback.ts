"use client";

import { useEffect, useRef, useState } from "react";
import { useCopy } from "@/hooks/use-copy";

/**
 * Copy-to-clipboard feedback for token-addressed links: remembers which token
 * was just copied and clears the confirmation after a short delay.
 */
export function useCopyFeedback() {
  const { copy } = useCopy();
  const [copiedToken, setCopiedToken] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const copyToken = async (token: string, text: string): Promise<boolean> => {
    if (!(await copy(text))) return false;
    setCopiedToken(token);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopiedToken(null), 2000);
    return true;
  };

  return { copiedToken, copyToken };
}

export type CopyFeedback = ReturnType<typeof useCopyFeedback>;
