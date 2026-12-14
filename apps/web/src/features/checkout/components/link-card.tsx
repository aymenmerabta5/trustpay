"use client";

import type * as React from "react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatMinor, payUrlForToken, type PaymentLinkItem } from "../models";
import type { CheckoutLinksWorkspace } from "../use-checkout-links";

export function LinkCard({
  ws,
  link,
}: {
  ws: CheckoutLinksWorkspace;
  link: PaymentLinkItem;
}): React.JSX.Element {
  const t = useTranslations("checkout");
  const token = link.token ?? link.slug;
  const selected = ws.qr.token === token;
  return (
    <Card>
      <CardContent className="flex flex-col gap-3 pt-4">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-semibold" dir="auto">
            {link.title}
          </h3>
          <Badge variant="secondary">{link.status}</Badge>
          {link.oneTime ? <Badge variant="outline">{t("links.oneTimeBadge")}</Badge> : null}
        </div>
        <dl className="grid gap-2 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-muted-foreground">{t("links.amountLabel")}</dt>
            <dd>
              {link.amountMinor !== null
                ? formatMinor(link.amountMinor, link.currency)
                : t("links.openAmount")}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">{t("links.payLinkLabel")}</dt>
            <dd>
              <code dir="ltr" className="break-all">
                {payUrlForToken(token)}
              </code>
            </dd>
          </div>
        </dl>
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-expanded={selected}
              onClick={() => ws.qr.toggle(token)}
            >
              {t("links.qrToggle")}
            </Button>
            {link.status === "active" ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={ws.flow.pending}
                onClick={() => ws.flow.deactivate(link.id)}
              >
                {t("links.deactivate")}
              </Button>
            ) : (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={ws.flow.pending}
                onClick={() => ws.flow.reactivate(link.id)}
              >
                {t("links.reactivate")}
              </Button>
            )}
          </div>
          {selected ? (
            <div className="flex flex-col items-start gap-2">
              {ws.qr.loading && !ws.qr.dataUrl ? (
                <Skeleton className="h-36 w-36" />
              ) : ws.qr.dataUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- data URL from the QR route
                <img src={ws.qr.dataUrl} alt={t("links.qrAlt")} width={144} height={144} />
              ) : null}
              <code dir="ltr" className="break-all text-xs">
                {payUrlForToken(token)}
              </code>
            </div>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}
