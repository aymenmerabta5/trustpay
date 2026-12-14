import type * as React from "react";
import { Pressable, View } from "react-native";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import { useTranslations } from "@/lib/i18n";
import type { DashboardTranslator } from "../use-dashboard-translations";

export function MoreToolsCard({
  t,
  onNotifications,
  onJobs,
  onAgent,
}: {
  t: DashboardTranslator;
  onNotifications(): void;
  onJobs(): void;
  onAgent(): void;
}): React.JSX.Element {
  const navigationT = useTranslations("navigation");
  const tools = [
    { key: "notifications", label: navigationT("notifications"), onPress: onNotifications },
    { key: "jobs", label: navigationT("jobs"), onPress: onJobs },
    { key: "agent", label: navigationT("agent"), onPress: onAgent },
  ] as const;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("more.title")}</CardTitle>
      </CardHeader>
      <CardContent>
        {tools.map((tool) => (
          <Pressable
            key={tool.key}
            accessibilityRole="button"
            onPress={tool.onPress}
            className="min-h-11 flex-row items-center justify-between gap-2 border-b border-border py-3 last:border-0"
          >
            <Text className="text-sm font-medium">{tool.label}</Text>
            <View className="size-2 rounded-full bg-muted-foreground" />
          </Pressable>
        ))}
      </CardContent>
    </Card>
  );
}
