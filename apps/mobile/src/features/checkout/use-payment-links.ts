"use client";

import { useState } from "react";
import { useCheckoutSessions, usePaymentLinks, useQrCode } from "./queries";
import { useCheckoutT } from "./use-checkout-translations";

/**
 * Remote-state section of the payment-links workspace: the link and session
 * lists plus the on-demand QR image for one selected link.
 */
export function usePaymentLinksWorkspace(signedOut: boolean) {
  const t = useCheckoutT();
  const linksQuery = usePaymentLinks();
  const sessionsQuery = useCheckoutSessions();
  const [qrToken, setQrToken] = useState<string | null>(null);
  const qrQuery = useQrCode(qrToken);

  return {
    links: {
      items: linksQuery.data ?? [],
      loading: !signedOut && linksQuery.isPending,
      error: linksQuery.error ? t("links.unavailable") : null,
    },
    sessions: {
      items: sessionsQuery.data ?? [],
      loading: !signedOut && sessionsQuery.isPending,
      error: sessionsQuery.error ? t("sessions.unavailable") : null,
    },
    qr: {
      token: qrToken,
      dataUrl: qrQuery.data?.dataUrl ?? null,
      payload: qrQuery.data?.payload ?? null,
      loading: qrQuery.isPending && qrToken !== null,
      error: qrQuery.error ? t("links.qrUnavailable") : null,
      refresh: () => {
        void qrQuery.refetch();
      },
      select: (token: string) => setQrToken(token),
      toggle: (token: string) => setQrToken((current) => (current === token ? null : token)),
    },
    refreshing:
      (linksQuery.isFetching && !linksQuery.isPending) ||
      (sessionsQuery.isFetching && !sessionsQuery.isPending),
    refresh: () => {
      void linksQuery.refetch();
      void sessionsQuery.refetch();
    },
  };
}

export type PaymentLinksWorkspace = ReturnType<typeof usePaymentLinksWorkspace>;
