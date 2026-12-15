import { useEffect, useRef, useState } from "react";
import { useLocalSearchParams } from "expo-router";
import * as SecureStore from "expo-secure-store";
import { useSurfaceTranslations } from "@/lib/translations";
import {
  isPendingEmailRequest,
  parseEmailCallbackParams,
  pendingEmailRequestValue,
  type EmailFlowKind,
} from "./model";
import { completeEmailCallbackCookie } from "./mutations";
import { useAuthNavigation } from "./use-auth-navigation";

/**
 * The Better Auth Expo server plugin appends the issued `Set-Cookie` header to
 * the callback deep link (`?cookie=...`) for magic-link and email verification.
 * This hook is the client half of that handoff: it validates that this device
 * started the flow, stores the cookie in the same secure storage the auth
 * client reads, refreshes the session, and leaves the auth stack for the app.
 */
const PENDING_KEY = "trustpay_auth_email_pending";

export async function markEmailRequestPending(kind: EmailFlowKind): Promise<void> {
  await SecureStore.setItemAsync(PENDING_KEY, pendingEmailRequestValue(kind, Date.now())).catch(
    () => undefined,
  );
}

async function consumeEmailRequestPending(kind: EmailFlowKind): Promise<boolean> {
  const stored = await SecureStore.getItemAsync(PENDING_KEY).catch(() => null);
  await SecureStore.deleteItemAsync(PENDING_KEY).catch(() => undefined);
  return isPendingEmailRequest(stored, kind, Date.now());
}

export function useEmailCallback(kind: EmailFlowKind): string | null {
  const t = useSurfaceTranslations("auth");
  const params = useLocalSearchParams<{
    cookie?: string | string[];
    error?: string | string[];
  }>();
  const { cookie, linkError } = parseEmailCallbackParams(params);
  const { dashboard } = useAuthNavigation();
  const [handoffError, setHandoffError] = useState<string | null>(null);
  const handled = useRef(false);

  useEffect(() => {
    if (!cookie || handled.current) return;
    handled.current = true;
    let active = true;
    void (async () => {
      try {
        if (!(await consumeEmailRequestPending(kind))) throw new Error("No pending email request");
        if (!(await completeEmailCallbackCookie(cookie))) throw new Error("No callback cookie");
        dashboard();
      } catch {
        if (active) setHandoffError(t("signInFailed"));
      }
    })();
    return () => {
      active = false;
    };
  }, [cookie, kind, dashboard, t]);

  if (handoffError) return handoffError;
  return linkError ? t("signInFailed") : null;
}
