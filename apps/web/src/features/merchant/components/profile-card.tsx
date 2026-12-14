"use client";
import type * as React from "react";
import { useLocale, useTranslations } from "next-intl";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatMerchantAmount } from "../model";
import type { Merchant } from "../queries";

interface ProfileCardProps {
  merchant: Merchant;
  pending: boolean;
  error: string | null;
  onEdit(): void;
}

export function ProfileCard({
  merchant,
  pending,
  error,
  onEdit,
}: ProfileCardProps): React.JSX.Element {
  const t = useTranslations("merchant");
  const locale = useLocale();

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex flex-col gap-1">
            <CardTitle as="h2">{merchant.businessName}</CardTitle>
            <CardDescription>
              {t("profile.slugLabel")}: <span dir="ltr">{merchant.slug}</span> ·{" "}
              {t("profile.emailLabel")}: <span dir="ltr">{merchant.email}</span> ·{" "}
              {t("profile.currencyLabel")}: {merchant.currency}
            </CardDescription>
          </div>
          <Badge variant="secondary">{merchant.status}</Badge>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <p className="text-sm text-muted-foreground">
          {t("profile.feeBpsLabel")}: <span dir="ltr">{merchant.feeBps}</span> ·{" "}
          {t("profile.feeFixedLabel")}:{" "}
          {formatMerchantAmount(merchant.feeFixedMinor, merchant.currency, locale)}
        </p>
        {merchant.logoStorageKey ? (
          <p className="text-xs text-muted-foreground" dir="ltr">
            {t("profile.logoKey")}: {merchant.logoStorageKey}
          </p>
        ) : null}
        {error ? (
          <Alert variant="destructive">
            <AlertTitle>{t("dialogs.errorTitle")}</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
        <div>
          <Button type="button" variant="outline" disabled={pending} onClick={onEdit}>
            {t("profile.edit")}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
