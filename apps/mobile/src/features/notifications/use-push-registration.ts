"use client";

import { useEffect, useRef } from "react";
import { Platform } from "react-native";
import { getExistingExpoPushToken } from "@/hooks/use-push";
import { registerNotificationDevice } from "./mutations";

/**
 * Additive (A12 Wave 1) push-token registration wiring: when an authenticated
 * session exists, register the device token with the notifications service —
 * but only when permission was already granted (the existing manual
 * "Enable push" button in the notifications workspace remains the prompting
 * path). Runs once per token; failures are swallowed (registration retries
 * next launch) and the token is never logged.
 */
export function usePushRegistration(enabled: boolean): void {
  const registeredToken = useRef<string | null>(null);

  useEffect(() => {
    if (!enabled) return;
    if (Platform.OS !== "ios" && Platform.OS !== "android") return;
    let cancelled = false;

    void (async () => {
      try {
        const token = await getExistingExpoPushToken();
        if (cancelled || token === null || registeredToken.current === token) return;
        await registerNotificationDevice(Platform.OS, token);
        registeredToken.current = token;
      } catch {
        // Intentionally silent: push registration must never break launch.
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [enabled]);
}
