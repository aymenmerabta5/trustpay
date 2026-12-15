import { useCallback } from "react";
import { router, useRouter, type Href } from "expo-router";

const REDIRECT_RETRY_MS = 350;
const REDIRECT_MAX_ATTEMPTS = 20;

/**
 * Protected destinations are removed from the navigator until the session
 * guard resolves, so a single navigation right after authentication can be
 * dropped by the router. Retries live at module scope because the auth screen
 * that triggered them may unmount when the guard flips. `navigate` (not
 * `replace`) keeps a landed redirect idempotent and avoids remounting the
 * destination on later attempts.
 */
function openWhenRegistered(href: Href): void {
  let attempts = 0;
  const attempt = (): void => {
    attempts += 1;
    try {
      router.navigate(href);
    } catch {
      // The navigation container may not be mounted yet; retry below.
    }
    if (attempts < REDIRECT_MAX_ATTEMPTS) setTimeout(attempt, REDIRECT_RETRY_MS);
  };
  attempt();
}

export function useAuthNavigation() {
  const navigator = useRouter();
  return {
    dashboard: useCallback(() => openWhenRegistered("/dashboard"), []),
    afterSignIn: useCallback(
      (twoFactor: boolean) =>
        twoFactor ? navigator.replace("/2fa") : openWhenRegistered("/dashboard"),
      [navigator],
    ),
    afterSignUp: useCallback(
      (hasSession: boolean) =>
        hasSession ? openWhenRegistered("/dashboard") : navigator.replace("/auth/verify-email"),
      [navigator],
    ),
    afterPasswordReset: useCallback(
      () => navigator.replace({ pathname: "/auth/sign-in", params: { reset: "success" } }),
      [navigator],
    ),
  };
}
