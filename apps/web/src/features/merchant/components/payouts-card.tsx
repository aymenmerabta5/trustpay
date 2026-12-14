"use client";
import type * as React from "react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { formatMerchantAmount, formatMerchantDate } from "../model";
import type { Payout } from "../queries";

interface PayoutsCardProps {
  payouts: Payout[];
  pending: boolean;
  onPayoutNow(): void;
}

export function PayoutsCard({
  payouts,
  pending,
  onPayoutNow,
}: PayoutsCardProps): React.JSX.Element {
  const t = useTranslations("merchant");
  const locale = useLocale();

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex flex-col gap-1">
            <CardTitle as="h2">{t("payouts.title")}</CardTitle>
            <CardDescription>{t("payouts.description")}</CardDescription>
          </div>
          <Button type="button" disabled={pending} onClick={onPayoutNow}>
            {t("payouts.payoutNow")}
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {payouts.length === 0 ? (
          <Empty>
            <EmptyHeader>
              <EmptyTitle>{t("payouts.empty")}</EmptyTitle>
              <EmptyDescription>{t("payouts.emptyDescription")}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <ul>
            {payouts.map((payout) => (
              <li
                key={payout.id}
                className="flex items-center justify-between gap-2 border-b py-3 last:border-b-0"
              >
                <span className="text-sm text-muted-foreground">
                  {formatMerchantDate(payout.createdAt, locale)}
                </span>
                <span className="font-medium tracking-tight">
                  {formatMerchantAmount(payout.netMinor, payout.currency, locale)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
