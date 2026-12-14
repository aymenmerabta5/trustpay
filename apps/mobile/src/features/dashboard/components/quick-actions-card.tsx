import type * as React from "react";
import { Pressable, View } from "react-native";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import { useTranslations } from "@/lib/i18n";
import type { DashboardTranslator } from "../use-dashboard-translations";

export function QuickActionsCard({
  t,
  onSend,
  onRequest,
  onWallet,
  onTransactions,
  onDisputes,
  onSettings,
}: {
  t: DashboardTranslator;
  onSend(): void;
  onRequest(): void;
  onWallet(): void;
  onTransactions(): void;
  onDisputes(): void;
  onSettings(): void;
}): React.JSX.Element {
  const dashboardT = useTranslations("dashboard");
  const trustpayT = useTranslations("trustpay");
  const navigationT = useTranslations("navigation");
  const actions = [
    {
      key: "send",
      label: trustpayT("nav.send"),
      description: t("quick.sendDescription"),
      onPress: onSend,
    },
    {
      key: "request",
      label: trustpayT("nav.request"),
      description: t("quick.requestDescription"),
      onPress: onRequest,
    },
    {
      key: "wallet",
      label: trustpayT("nav.wallet"),
      description: t("quick.walletDescription"),
      onPress: onWallet,
    },
    {
      key: "transactions",
      label: trustpayT("nav.transactions"),
      description: t("quick.transactionsDescription"),
      onPress: onTransactions,
    },
    {
      key: "disputes",
      label: trustpayT("nav.disputes"),
      description: t("quick.disputesDescription"),
      onPress: onDisputes,
    },
    {
      key: "settings",
      label: navigationT("settings"),
      description: t("quick.settingsDescription"),
      onPress: onSettings,
    },
  ] as const;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{dashboardT("actions.title")}</CardTitle>
        <CardDescription>{t("quick.description")}</CardDescription>
      </CardHeader>
      <CardContent>
        {actions.map((action) => (
          <Pressable
            key={action.key}
            accessibilityRole="button"
            accessibilityLabel={`${action.label}. ${action.description}`}
            onPress={action.onPress}
            className="min-h-11 flex-row items-center gap-3 border-b border-border py-3 last:border-0"
          >
            <View className="size-9 items-center justify-center rounded-lg bg-muted">
              <Text className="text-sm font-semibold text-muted-foreground">
                {action.label.slice(0, 1).toUpperCase()}
              </Text>
            </View>
            <View className="min-w-0 flex-1">
              <Text className="text-sm font-medium">{action.label}</Text>
              <Text className="text-xs text-muted-foreground">{action.description}</Text>
            </View>
          </Pressable>
        ))}
      </CardContent>
    </Card>
  );
}
