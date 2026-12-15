"use client";

import { useState } from "react";
import { useRouter, type Href } from "expo-router";
import * as Clipboard from "expo-clipboard";
import { useAuth } from "@/hooks/use-auth";
import { useCheckoutT } from "./use-checkout-translations";
import { parseCheckoutToken } from "./models";

/**
 * QR-scan workflow (fallback build). `expo-camera` is not present in
 * `apps/mobile` dependencies, so this screen ships manual token entry plus
 * paste-link from the clipboard. TODO(A05/integrator): add `expo-camera`
 * (with permissions + config plugin) and swap this entry/paste flow for a
 * live camera scanner that feeds the same `parseCheckoutToken` result into
 * `/pay/<token>`. Do not add the dependency silently here.
 */
export function useQrScan() {
  const t = useCheckoutT();
  const router = useRouter();
  const auth = useAuth();
  const [linkText, setLinkText] = useState("");
  const [invalid, setInvalid] = useState(false);
  const [pasteEmpty, setPasteEmpty] = useState(false);
  const [pasteFailed, setPasteFailed] = useState(false);
  const [pasting, setPasting] = useState(false);
  const signedOut = !auth.isPending && !auth.isAuthenticated;

  function openToken(raw: string): void {
    const token = parseCheckoutToken(raw);
    if (!token) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    // The pay route is auth-guarded by the root stack; send guests to sign in.
    router.push((signedOut ? "/auth/sign-in" : `/pay/${token}`) as Href);
  }

  return {
    t,
    signedOut,
    signIn: () => router.push("/auth/sign-in" as Href),
    goBack: () => {
      if (router.canGoBack()) router.back();
      else router.replace("/pay" as Href);
    },
    linkText,
    setLinkText: (value: string) => {
      setInvalid(false);
      setPasteEmpty(false);
      setPasteFailed(false);
      setLinkText(value);
    },
    invalid,
    pasteEmpty,
    pasteFailed,
    pasting,
    canSubmit: linkText.trim().length > 0 && !pasting,
    submit: () => openToken(linkText),
    paste: () => {
      if (pasting) return;
      void (async () => {
        setPasting(true);
        setPasteEmpty(false);
        setPasteFailed(false);
        try {
          const text = await Clipboard.getStringAsync();
          if (!text.trim()) {
            setPasteEmpty(true);
            return;
          }
          setLinkText(text);
          openToken(text);
        } catch {
          setPasteFailed(true);
        } finally {
          setPasting(false);
        }
      })();
    },
  };
}

export type QrScanWorkspace = ReturnType<typeof useQrScan>;
