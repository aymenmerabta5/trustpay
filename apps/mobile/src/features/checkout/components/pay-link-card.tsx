import type * as React from "react";
import { View } from "react-native";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Text } from "@/components/ui/text";
import { formatCheckoutDate, formatMinor, isLinkExpired } from "../models";
import type { usePayToken } from "../use-pay-token";
import { PayDetailRow } from "./pay-detail-row";

export function PayLinkCard({ ws }: { ws: ReturnType<typeof usePayToken> }): React.JSX.Element {
  const { t, link, locale } = ws;
  if (!link) return <></>;
  const expired = isLinkExpired(link);
  const closed = link.status !== "active" || expired;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{link.title}</CardTitle>
        <CardDescription>{link.description ?? t("pay.description")}</CardDescription>
      </CardHeader>
      <CardContent className="gap-3">
        <View className="flex-row flex-wrap items-center gap-2">
          <Badge variant="secondary">{link.status}</Badge>
          {closed ? (
            <Badge variant="outline">
              {expired ? t("pay.expiredTitle") : t("pay.closedTitle")}
            </Badge>
          ) : null}
          {link.oneTime ? <Badge variant="outline">{t("links.oneTimeBadge")}</Badge> : null}
        </View>

        {link.merchantSlug ? (
          <PayDetailRow label={t("pay.merchant")} value={link.merchantSlug} />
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
          <PayDetailRow
            label={t("pay.expires")}
            value={formatCheckoutDate(link.expiresAt, locale)}
          />
        ) : null}

        {!closed ? (
          <>
            {ws.amount.needsInput ? (
              <View className="gap-2">
                <Text className="text-sm font-medium">{t("pay.amountLabel")}</Text>
                <Input
                  value={ws.amount.value}
                  onChangeText={ws.amount.set}
                  placeholder="50.00"
                  keyboardType="decimal-pad"
                  maxLength={18}
                  accessibilityLabel={t("pay.amountLabel")}
                />
                {ws.amount.error ? (
                  <Text accessibilityRole="alert" className="text-sm text-destructive">
                    {ws.amount.error}
                  </Text>
                ) : null}
              </View>
            ) : null}

            <View className="gap-2">
              <Text className="text-sm font-medium">{t("pay.guestEmailLabel")}</Text>
              <Input
                value={ws.email.value}
                onChangeText={ws.email.set}
                placeholder="you@example.com"
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                autoComplete="email"
                textContentType="emailAddress"
                returnKeyType="go"
                onSubmitEditing={ws.flow.pay}
                accessibilityLabel={t("pay.guestEmailLabel")}
              />
              {ws.email.error ? (
                <Text accessibilityRole="alert" className="text-sm text-destructive">
                  {ws.email.error}
                </Text>
              ) : (
                <Text className="text-xs text-muted-foreground">{t("pay.guestEmailHint")}</Text>
              )}
            </View>

            <Button
              disabled={ws.flow.pending || ws.email.error !== null}
              isLoading={ws.flow.pending}
              onPress={ws.flow.pay}
            >
              {ws.flow.pending ? t("pay.paying") : t("pay.pay")}
            </Button>
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}
