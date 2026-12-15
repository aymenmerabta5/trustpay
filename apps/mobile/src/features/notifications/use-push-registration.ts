"use client";

import { useEffect, useRef } from "react";
import { Platform } from "react-native";
import { getExistingExpoPushToken } from "@/hooks/use-push";
import { useAuthOwnedEffect } from "@/hooks/use-auth-owned-effect";
import { useQueryAuthGeneration } from "./queries";
import { registerNotificationDevice } from "./mutations";

/**
 * Additive (A12 Wave 1) push-token registration wiring: when an authenticated
 * session exists, register the device token with the notifications service —
 * but only when permission was already granted (the existing manual
 * "Enable push" button in the notifications workspace remains the prompting
 * path). Runs once per token and auth generation; failures are swallowed
 * (registration retries next launch) and the token is never logged.
 */
export function usePushRegistration(enabled: boolean): void {
  const captureOwner = useAuthOwnedEffect();
  const generation = useQueryAuthGeneration();
  const registered = useRef<{ token: string; generation: number } | null>(null);

  useEffect(() => {
    if (!enabled) {
      registered.current = null;
      return;
    }
    if (Platform.OS !== "ios" && Platform.OS !== "android") return;
    let cancelled = false;
    const isCurrent = captureOwner();

    void (async () => {
      try {
        const token = await getExistingExpoPushToken();
        if (cancelled || !isCurrent() || token === null) return;
        if (registered.current?.token === token && registered.current.generation === generation)
          return;
        await registerNotificationDevice(Platform.OS, token);
        if (isCurrent()) registered.current = { token, generation };
      } catch {
        // Intentionally silent: push registration must never break launch.
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [enabled, captureOwner, generation]);
}
