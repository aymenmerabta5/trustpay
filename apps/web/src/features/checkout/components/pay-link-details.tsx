"use client";

import type * as React from "react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { CardHeader, CardTitle } from "@/components/ui/card";
import { formatMinor, isLinkExpired } from "../models";
import type { PayTokenWorkspace } from "../use-pay-token";

/** Link title, closed/expired state and the read-only payment facts. */
export function PayLinkDetails({ ws }: { ws: PayTokenWorkspace }): React.JSX.Element {
  const t = useTranslations("checkout");
  const link = ws.link;
  if (!link) return <></>;
  const expired = isLinkExpired(link);
  const closed = link.status !== "active" || expired;

  return (
    <>
      <CardHeader>
        <CardTitle as="h2" dir="auto">
          {link.title}
        </CardTitle>
      </CardHeader>
      {closed ? (
        <Badge variant="secondary" className="w-fit">
          {expired ? t("pay.expiredTitle") : t("pay.closedTitle")}
        </Badge>
      ) : null}
      <dl className="grid gap-2 text-sm sm:grid-cols-2">
        {link.merchantName || link.merchantSlug ? (
          <div>
            <dt className="text-muted-foreground">{t("pay.merchant")}</dt>
            <dd dir="auto" className="flex flex-wrap items-center gap-2">
              <span>{link.merchantName ?? link.merchantSlug}</span>
              {link.merchantName ? (
                <Badge variant="secondary">{t("qr.verifiedMerchant")}</Badge>
              ) : null}
            </dd>
          </div>
        ) : null}
        <div>
          <dt className="text-muted-foreground">{t("pay.amount")}</dt>
          <dd>
            {link.amountMinor !== null
              ? formatMinor(link.amountMinor, link.currency)
              : ws.amountMinor !== null
                ? formatMinor(ws.amountMinor, link.currency)
                : "—"}
          </dd>
        </div>
        {link.description ? (
          <div>
            <dt className="text-muted-foreground">{t("pay.note")}</dt>
            <dd dir="auto">{link.description}</dd>
          </div>
        ) : null}
        {link.expiresAt ? (
          <div>
            <dt className="text-muted-foreground">{t("pay.expires")}</dt>
            <dd>
              <time dateTime={link.expiresAt}>{new Date(link.expiresAt).toLocaleString()}</time>
            </dd>
          </div>
        ) : null}
      </dl>
    </>
  );
}
