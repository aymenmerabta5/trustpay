import type * as React from "react";
import { View } from "react-native";
import { Badge } from "@/components/ui/badge";
import { CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatCheckoutDate, formatMinor, isLinkExpired } from "../models";
import type { usePayToken } from "../use-pay-token";
import { PayDetailRow } from "./pay-detail-row";

/** Header, status badges and the read-only facts of a payment link. */
export function PayLinkSummary({ ws }: { ws: ReturnType<typeof usePayToken> }): React.JSX.Element {
  const { t, link, locale } = ws;
  if (!link) return <></>;
  const expired = isLinkExpired(link);
  const closed = link.status !== "active" || expired;

  return (
    <>
      <CardHeader>
        <CardTitle>{link.title}</CardTitle>
        <CardDescription>{link.description ?? t("pay.description")}</CardDescription>
      </CardHeader>
      <View className="flex-row flex-wrap items-center gap-2">
        <Badge variant="secondary">{link.status}</Badge>
        {closed ? (
          <Badge variant="outline">{expired ? t("pay.expiredTitle") : t("pay.closedTitle")}</Badge>
        ) : null}
        {link.oneTime ? <Badge variant="outline">{t("links.oneTimeBadge")}</Badge> : null}
      </View>

      {link.merchantName || link.merchantSlug ? (
        <PayDetailRow
          label={t("pay.merchant")}
          value={link.merchantName ?? link.merchantSlug ?? ""}
        />
      ) : null}
      <PayDetailRow
        label={t("pay.amount")}
        value={
          link.amountMinor !== null
            ? formatMinor(link.amountMinor, link.currency, locale)
            : ws.amount.minor !== null
              ? formatMinor(ws.amount.minor, link.currency, locale)
              : t("pay.openAmount")
        }
      />
      {link.expiresAt ? (
        <PayDetailRow label={t("pay.expires")} value={formatCheckoutDate(link.expiresAt, locale)} />
      ) : null}
    </>
  );
}
