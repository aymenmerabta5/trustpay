import type * as React from "react";
import { View } from "react-native";
import { Badge } from "@/components/ui/badge";
import { Text } from "@/components/ui/text";
import type { AdminNativeTranslate } from "@/features/admin-users/messages";
import { formatDzdMajor } from "../model";
import type { ScoredPayment } from "../types";

/** Merchant verification block for a scored QR payload. */
export function FraudQrVerification({
  t,
  locale,
  qr,
}: {
  t: AdminNativeTranslate;
  locale: string;
  qr: NonNullable<ScoredPayment["qrVerification"]>;
}): React.JSX.Element {
  const merchant = qr.merchantName?.trim() || null;
  return (
    <View className="gap-2 rounded-md border border-border p-2.5">
      <Text className="text-xs font-medium text-muted-foreground">{t("scorer.qrTitle")}</Text>
      <View className="flex-row flex-wrap items-center gap-2">
        <Text className="text-sm font-medium">{merchant ?? t("scorer.qrUnverifiedMerchant")}</Text>
        {qr.merchantTrusted ? <Badge>{t("scorer.qrVerifiedMerchant")}</Badge> : null}
        <Badge variant="secondary">
          {qr.isDynamic ? t("scorer.qrDynamic") : t("scorer.qrStatic")}
        </Badge>
        {qr.boundAmountDzd !== null ? (
          <Badge variant="outline">
            {t("scorer.qrBoundAmount")}: {formatDzdMajor(qr.boundAmountDzd, locale)}
          </Badge>
        ) : null}
      </View>
      {qr.hardRejects.length > 0 ? (
        <View className="flex-row flex-wrap items-center gap-1.5">
          <Text className="text-xs text-muted-foreground">{t("scorer.qrHardRejects")}</Text>
          {qr.hardRejects.map((code, index) => (
            <Badge key={`${code}-${index}`} variant="destructive">
              {code}
            </Badge>
          ))}
        </View>
      ) : null}
      {qr.warnings.length > 0 ? (
        <View className="flex-row flex-wrap items-center gap-1.5">
          <Text className="text-xs text-muted-foreground">{t("scorer.qrWarnings")}</Text>
          {qr.warnings.map((code, index) => (
            <Badge key={`${code}-${index}`} variant="outline">
              {code}
            </Badge>
          ))}
        </View>
      ) : null}
    </View>
  );
}
