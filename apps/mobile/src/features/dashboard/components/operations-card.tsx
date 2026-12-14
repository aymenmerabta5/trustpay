import type * as React from "react";
import { View } from "react-native";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import { useTranslations } from "@/lib/i18n";
import type { DashboardTranslator } from "../use-dashboard-translations";

export function OperationsCard({
  isAdmin,
  t,
  onOpenAdmin,
  onOpenDisputes,
  onOpenSettings,
}: {
  isAdmin: boolean;
  t: DashboardTranslator;
  onOpenAdmin(): void;
  onOpenDisputes(): void;
  onOpenSettings(): void;
}): React.JSX.Element {
  const dashboardT = useTranslations("dashboard");
  const trustpayT = useTranslations("trustpay");
  const settingsT = useTranslations("settings");
  const navigationT = useTranslations("navigation");

  if (!isAdmin) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>{settingsT("securityTitle")}</CardTitle>
          <CardDescription>{settingsT("securityDescription")}</CardDescription>
        </CardHeader>
        <CardContent>
          <Button size="sm" variant="outline" className="self-start" onPress={onOpenSettings}>
            <Text>{navigationT("settings")}</Text>
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="border-brand/25 bg-brand-soft/30">
      <CardHeader>
        <CardTitle>{trustpayT("nav.adminSection")}</CardTitle>
        <CardDescription>{t("operations.adminDescription")}</CardDescription>
      </CardHeader>
      <CardContent className="gap-2">
        <Button size="sm" className="self-start" onPress={onOpenAdmin}>
          <Text>{dashboardT("checks.openAdmin")}</Text>
        </Button>
        <View className="flex-row gap-2">
          <Button size="sm" variant="outline" className="flex-1" onPress={onOpenAdmin}>
            <Text>{trustpayT("nav.fraud")}</Text>
          </Button>
          <Button size="sm" variant="outline" className="flex-1" onPress={onOpenDisputes}>
            <Text>{trustpayT("nav.adminDisputes")}</Text>
          </Button>
        </View>
      </CardContent>
    </Card>
  );
}
