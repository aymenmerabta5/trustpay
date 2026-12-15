import type * as React from "react";
import { View } from "react-native";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Text } from "@/components/ui/text";
import { usePlatformI18n } from "@/lib/i18n";
import { formatSafetyAmount } from "../model";
import type { SafetyTranslate } from "../use-safety-translations";
import type { SafetySettings } from "../use-safety-settings";

/** Receipt verification, fraud report form and the customer's reports. */
export function SafetyEvidence({
  state,
  t,
}: {
  state: SafetySettings;
  t: SafetyTranslate;
}): React.JSX.Element {
  const { locale } = usePlatformI18n();
  const amount = (minor: number, currency: string) => formatSafetyAmount(minor, currency, locale);

  return (
    <>
      <View className="gap-2">
        <Text className="text-sm font-medium">{t("receiptTitle")}</Text>
        <Text className="text-xs text-muted-foreground">{t("receiptDescription")}</Text>
        <Input
          value={state.receipt.reference}
          onChangeText={state.receipt.setReference}
          placeholder={t("receiptLabel")}
          autoCapitalize="characters"
          accessibilityLabel={t("receiptLabel")}
        />
        <Button
          variant="outline"
          size="sm"
          className="self-start"
          onPress={() => void state.receipt.verify()}
          disabled={state.receipt.pending || state.receipt.reference.trim().length === 0}
        >
          <Text>{t("receiptAction")}</Text>
        </Button>
        {state.receipt.result?.verified ? (
          <View className="gap-0.5">
            <Text className="text-sm font-medium">{t("verifiedTitle")}</Text>
            <Text className="text-xs">
              {t("merchant", { merchant: state.receipt.result.merchantName ?? "TrustPay" })}
            </Text>
            <Text className="text-xs">
              {t("amount", {
                amount: amount(
                  state.receipt.result.amountMinor ?? 0,
                  state.receipt.result.currency ?? "DZD",
                ),
              })}
            </Text>
          </View>
        ) : state.receipt.result ? (
          <Text className="text-xs text-muted-foreground">{t("receiptNotFound")}</Text>
        ) : null}
        {state.receipt.error ? (
          <Text accessibilityRole="alert" className="text-xs text-destructive">
            {t("receiptError")}
          </Text>
        ) : null}
      </View>

      <View className="gap-2">
        <Text className="text-sm font-medium">{t("reportTitle")}</Text>
        <Text className="text-xs text-muted-foreground">{t("reportDescription")}</Text>
        <Input
          value={state.report.details}
          onChangeText={state.report.setDetails}
          placeholder={t("reportDetails")}
          multiline
          maxLength={2000}
          accessibilityLabel={t("reportDetails")}
        />
        <Button
          size="sm"
          className="self-start"
          onPress={state.report.submit}
          disabled={state.report.pending}
        >
          <Text>{t("reportAction")}</Text>
        </Button>
        {state.report.reference ? (
          <Text className="text-xs text-muted-foreground">
            {t("reportSuccess", { reference: state.report.reference })}
          </Text>
        ) : null}
        {state.report.error ? (
          <Text accessibilityRole="alert" className="text-xs text-destructive">
            {t("reportError")}
          </Text>
        ) : null}
      </View>

      <View className="gap-1">
        <Text className="text-sm font-medium">{t("reportsTitle")}</Text>
        {state.reports.length === 0 ? (
          <Text className="text-xs text-muted-foreground">{t("reportsEmpty")}</Text>
        ) : (
          state.reports.map((report) => (
            <Text key={report.reference} className="text-xs">
              {report.reference} · {report.status}
            </Text>
          ))
        )}
      </View>
    </>
  );
}
