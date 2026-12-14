"use client";

import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback } from "react";
import { parseTrustpayToken, type TrustpayDeepLinkKind } from "./deep-link-model";

export interface DeepLinkState {
  kind: TrustpayDeepLinkKind;
  /** Validated token, or `null` when the link is unusable. */
  token: string | null;
  goToDashboard: () => void;
}

/**
 * Workflow hook for the deep-link shells: owns route-param parsing and the
 * exit navigation so the screen stays a focused view. Fetching the payment
 * or request belongs to the owning slice in Wave 2 (A05/A04), not here.
 */
export function useDeepLink(kind: TrustpayDeepLinkKind): DeepLinkState {
  const params = useLocalSearchParams<{ token?: string }>();
  const router = useRouter();
  const token = parseTrustpayToken(params.token);

  const goToDashboard = useCallback(() => {
    router.replace("/dashboard");
  }, [router]);

  return { kind, token, goToDashboard };
}
