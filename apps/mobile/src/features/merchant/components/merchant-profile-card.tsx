import type * as React from "react";
import { View } from "react-native";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import { formatMerchantAmount } from "../model";
import type { Merchant } from "../queries";
import type { MerchantProfileModel } from "../use-merchant-profile";
import type { MerchantTranslator } from "../use-merchant-translations";
import { MerchantErrorAlert } from "./merchant-error-alert";

function DetailRow({
  label,
  value,
  ltr,
}: {
  label: string;
  value: string;
  ltr?: boolean;
}): React.JSX.Element {
  return (
    <View className="gap-0.5">
      <Text className="text-xs text-muted-foreground">{label}</Text>
      <Text
        style={ltr ? { writingDirection: "ltr" } : undefined}
        className="font-medium"
        numberOfLines={2}
      >
        {value}
      </Text>
    </View>
  );
}

interface MerchantProfileCardProps {
  merchant: Merchant;
  model: MerchantProfileModel;
  t: MerchantTranslator;
  locale: string;
}

export function MerchantProfileCard({
  merchant,
  model,
  t,
  locale,
}: MerchantProfileCardProps): React.JSX.Element {
  return (
    <Card>
      <CardHeader>
        <View className="flex-row items-start justify-between gap-3">
          <CardTitle className="flex-1">{merchant.businessName}</CardTitle>
          <Badge variant="secondary">{merchant.status}</Badge>
        </View>
      </CardHeader>
      <CardContent className="gap-3">
        <MerchantErrorAlert t={t} message={model.formError} />
        <View className="gap-2">
          <DetailRow label={t("profile.slugLabel")} value={merchant.slug} ltr />
          <DetailRow label={t("profile.emailLabel")} value={merchant.email} ltr />
          <DetailRow label={t("profile.currencyLabel")} value={merchant.currency} />
          <DetailRow label={t("profile.feeBpsLabel")} value={String(merchant.feeBps)} />
          <DetailRow
            label={t("profile.feeFixedLabel")}
            value={formatMerchantAmount(merchant.feeFixedMinor, merchant.currency, locale)}
          />
          {merchant.logoStorageKey ? (
            <DetailRow label={t("profile.logoKey")} value={merchant.logoStorageKey} ltr />
          ) : null}
        </View>
        <Button
          variant="outline"
          disabled={model.pending}
          onPress={() => model.openProfileDialog(merchant)}
        >
          {t("profile.edit")}
        </Button>
      </CardContent>
    </Card>
  );
}
