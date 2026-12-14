"use client";

import type * as React from "react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { formatMinor } from "../models";
import type { CheckoutLinksWorkspace } from "../use-checkout-links";

export function SessionsList({ ws }: { ws: CheckoutLinksWorkspace }): React.JSX.Element {
  const t = useTranslations("checkout");
  return (
    <section aria-label={t("sessions.title")} className="flex flex-col gap-3">
      <h2 className="text-xl font-semibold tracking-tight">{t("sessions.title")}</h2>
      {ws.sessionsLoading ? (
        <Skeleton className="h-24 w-full" />
      ) : ws.sessions.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>{t("sessions.empty")}</EmptyTitle>
          </EmptyHeader>
        </Empty>
      ) : (
        <ul className="flex flex-col gap-2 text-sm">
          {ws.sessions.map((session) => (
            <li key={session.id} className="flex flex-wrap items-center gap-2">
              <Badge variant="secondary">{session.status}</Badge>
              <span>{formatMinor(session.amountMinor, session.currency)}</span>
              <span className="text-muted-foreground">
                {t("sessions.netLabel")}: {formatMinor(session.netMinor, session.currency)}
              </span>
              {session.invoiceId ? (
                <a className="underline" href={`/invoices/${session.invoiceId}`}>
                  {t("sessions.invoiceLink")}
                </a>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
