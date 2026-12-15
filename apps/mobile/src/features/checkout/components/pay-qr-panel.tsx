import type * as React from "react";
import { View } from "react-native";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Text } from "@/components/ui/text";
import { formatMinor, qrRejectErrorKey, qrWarningKey } from "../models";
import type { usePayToken } from "../use-pay-token";

/** QR paste/scan panel with verification evidence and payer-safe warnings. */
export function PayQrPanel({ ws }: { ws: ReturnType<typeof usePayToken> }): React.JSX.Element {
  const { t, locale } = ws;
  return (
    <View className="gap-2 rounded-md border border-border p-3">
      <Text className="text-sm font-medium">{t("qr.title")}</Text>
      <Text className="text-xs text-muted-foreground">{t("qr.description")}</Text>
      <Input
        value={ws.qr.payload}
        onChangeText={ws.qr.setPayload}
        placeholder={t("qr.placeholder")}
        autoCapitalize="none"
        autoCorrect={false}
        multiline
        maxLength={1024}
        accessibilityLabel={t("qr.title")}
      />
      <View className="flex-row flex-wrap items-center gap-2">
        {(["camera", "gallery", "url"] as const).map((source) => (
          <Button
            key={source}
            size="sm"
            variant={ws.qr.source === source ? "secondary" : "outline"}
            onPress={() => ws.qr.setSource(source)}
          >
            {t(`qr.source.${source}`)}
          </Button>
        ))}
        <Button
          size="sm"
          variant="outline"
          disabled={ws.qr.verifying || ws.qr.payload.trim().length === 0}
          isLoading={ws.qr.verifying}
          onPress={ws.qr.verify}
        >
          {t("qr.verify")}
        </Button>
      </View>

      {ws.qr.errorKey ? (
        <Text accessibilityRole="alert" className="text-sm text-destructive">
          {t(`errors.${ws.qr.errorKey}`)}
        </Text>
      ) : null}

      {ws.qr.verification ? (
        <View className="gap-1 rounded-md bg-muted/40 p-3">
          <Badge
            variant={ws.qr.verification.ok ? "secondary" : "destructive"}
            className="self-start"
          >
            {ws.qr.verification.ok ? t("qr.verified") : t("qr.notVerified")}
          </Badge>
          <Text className="text-sm">
            {t("qr.merchantLine", {
              merchant: ws.qr.verification.merchantName ?? t("qr.unknownMerchant"),
            })}
          </Text>
          <Text className="text-sm">
            {t("qr.amountLine", {
              amount: formatMinor(
                ws.qr.verification.amountMinor,
                ws.qr.verification.currency,
                locale,
              ),
            })}
          </Text>
          {ws.qr.verification.hardRejects.map((code) => (
            <Text key={code} className="text-xs text-destructive">
              {t(`errors.${qrRejectErrorKey(code)}`)}
            </Text>
          ))}
          {ws.qr.verification.warnings.map((code) => (
            <Text key={code} className="text-xs text-muted-foreground">
              {t(`qr.warnings.${qrWarningKey(code)}`)}
            </Text>
          ))}
          {ws.qr.safetyWarnings.map((message) => (
            <View key={message.code} className="gap-0.5">
              <Text
                className={
                  message.severity === "danger"
                    ? "text-xs font-medium text-destructive"
                    : "text-xs font-medium"
                }
              >
                {message.title}
              </Text>
              <Text className="text-xs text-muted-foreground">{message.body}</Text>
            </View>
          ))}
          {ws.qr.verification.hardRejects.includes("merchant_name_mismatch") &&
          !ws.qr.merchantNameConfirmed ? (
            <Button
              size="sm"
              variant="destructive"
              className="self-start"
              onPress={ws.qr.confirmMerchantName}
            >
              {t("qr.confirmMismatch")}
            </Button>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
