"use client";
import type * as React from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import { formatMerchantAmount } from "../model";
import type { Merchant } from "../queries";
import type { MerchantTranslator } from "../use-merchant-translations";

interface MerchantProfileCardProps {
  merchant: Merchant;
  t: MerchantTranslator;
  locale: string;
}

export function MerchantProfileCard({
  merchant,
  t,
  locale,
}: MerchantProfileCardProps): React.JSX.Element {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{merchant.businessName}</CardTitle>
        <CardDescription>
          {t("profile.slug")}: {merchant.slug} · {t("profile.currency")}: {merchant.currency} ·{" "}
          {merchant.status}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Text className="text-sm text-muted-foreground">
          {t("profile.fee")}: {merchant.feeBps} bps +{" "}
          {formatMerchantAmount(merchant.feeFixedMinor, merchant.currency, locale)}
        </Text>
      </CardContent>
    </Card>
  );
}
