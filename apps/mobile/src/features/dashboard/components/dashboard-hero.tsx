import type * as React from "react";
import { View } from "react-native";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import { useTranslations } from "@/lib/i18n";
import { initialsFor } from "../model";
import type { DashboardTranslator } from "../use-dashboard-translations";

export function DashboardHero({
  name,
  email,
  roleLabel,
  pending,
  t,
  onSend,
  onRequest,
  onWallet,
}: {
  name?: string | null;
  email?: string | null;
  roleLabel: string;
  pending: boolean;
  t: DashboardTranslator;
  onSend(): void;
  onRequest(): void;
  onWallet(): void;
}): React.JSX.Element {
  const dashboardT = useTranslations("dashboard");
  const trustpayT = useTranslations("trustpay");
  const greeting = name || email || dashboardT("userFallback");

  return (
    <Card className="gap-4 border-brand/20 bg-brand-soft/40 py-5">
      <View className="gap-4 px-5">
        <Badge variant="secondary" className="self-start bg-brand-soft">
          <Text className="text-brand">{t("hero.badge")}</Text>
        </Badge>
        <View className="flex-row items-center gap-3">
          <Avatar size="lg">
            <AvatarFallback className="bg-brand-soft" textClassName="text-brand font-semibold">
              {initialsFor(name, email)}
            </AvatarFallback>
          </Avatar>
          <View className="min-w-0 flex-1 gap-1">
            <Text accessibilityRole="header" className="text-xl font-bold">
              {pending
                ? dashboardT("desktop.checkingSession")
                : dashboardT("welcome", { name: greeting })}
            </Text>
            {email ? (
              <Text numberOfLines={1} className="text-sm text-muted-foreground">
                {email}
              </Text>
            ) : null}
          </View>
        </View>
        <View className="flex-row flex-wrap items-center gap-2">
          <Badge variant="outline">
            <Text>{roleLabel}</Text>
          </Badge>
        </View>
        <Text className="text-sm text-muted-foreground">{dashboardT("single.description")}</Text>
        <View className="flex-row flex-wrap gap-2">
          <Button size="sm" onPress={onSend}>
            <Text>{trustpayT("nav.send")}</Text>
          </Button>
          <Button size="sm" variant="outline" onPress={onRequest}>
            <Text>{trustpayT("nav.request")}</Text>
          </Button>
          <Button size="sm" variant="ghost" onPress={onWallet}>
            <Text>{dashboardT("openWallet")}</Text>
          </Button>
        </View>
      </View>
    </Card>
  );
}
