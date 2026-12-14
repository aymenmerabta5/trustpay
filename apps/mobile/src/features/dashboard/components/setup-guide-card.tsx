import * as React from "react";
import { Pressable, View } from "react-native";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import { useTranslations } from "@/lib/i18n";

const ARCHITECTURE = [
  ["architecture.layerUi", "architecture.uiDescription"],
  ["architecture.layerTransport", "architecture.transportDescription"],
  ["architecture.layerApplication", "architecture.applicationDescription"],
  ["architecture.layerDomain", "architecture.domainDescription"],
  ["architecture.layerVendors", "architecture.vendorsDescription"],
  ["architecture.layerSupporting", "architecture.supportingDescription"],
] as const;

const CHECKS = [
  ["checks.architecture", "bun run check"],
  ["checks.typecheck", "bun run typecheck"],
  ["checks.lint", "bun run lint:all"],
] as const;

const MODULES = [
  ["@repo/ui", "modules.uiDescription"],
  ["@repo/auth", "modules.authDescription"],
  ["@repo/database", "modules.databaseDescription"],
] as const;

export function SetupGuideCard({
  isAdmin,
  onOpenAdmin,
}: {
  isAdmin: boolean;
  onOpenAdmin(): void;
}): React.JSX.Element {
  const t = useTranslations("dashboard");
  const [open, setOpen] = React.useState(false);

  return (
    <Card className="gap-0 py-0">
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((current) => !current)}
        className="min-h-11 flex-row items-center justify-between gap-3 px-5 py-4"
      >
        <Text className="text-base font-semibold">{t("header.setupGuide")}</Text>
        <Text aria-hidden className="text-lg text-muted-foreground">
          {open ? "−" : "+"}
        </Text>
      </Pressable>
      {open ? (
        <CardContent className="gap-6 border-t border-border py-5">
          <View className="gap-3">
            <Text accessibilityRole="header" className="text-base font-semibold">
              {t("architecture.title")}
            </Text>
            {ARCHITECTURE.map(([name, description]) => (
              <View key={name} className="gap-0.5">
                <Text className="text-sm font-medium">{t(name)}</Text>
                <Text className="text-sm text-muted-foreground">{t(description)}</Text>
              </View>
            ))}
            <Text className="text-sm text-muted-foreground">{t("architecture.description")}</Text>
          </View>

          <View className="gap-3 border-t border-border pt-5">
            <Text accessibilityRole="header" className="text-base font-semibold">
              {t("checks.title")}
            </Text>
            <Text className="text-sm text-muted-foreground">{t("checks.instructions")}</Text>
            <View className="gap-3 rounded-lg border border-border bg-muted p-4">
              {CHECKS.map(([name, command]) => (
                <View key={name} className="gap-0.5">
                  <Text className="text-xs text-muted-foreground">{t(name)}</Text>
                  <Text className="font-mono text-xs">$ {command}</Text>
                </View>
              ))}
            </View>
            <Text className="text-sm text-muted-foreground">{t("checks.reviewResults")}</Text>
            {isAdmin ? (
              <Button variant="outline" size="sm" className="self-start" onPress={onOpenAdmin}>
                <Text>{t("checks.openAdmin")}</Text>
              </Button>
            ) : null}
          </View>

          <View className="gap-3 border-t border-border pt-5">
            <Text accessibilityRole="header" className="text-base font-semibold">
              {t("modules.title")}
            </Text>
            <Text className="text-sm text-muted-foreground">
              {t("modules.summary", { count: MODULES.length })}
            </Text>
            {MODULES.map(([name, description]) => (
              <View
                key={name}
                className="flex-row items-start justify-between gap-3 border-b border-border pb-2 last:border-0"
              >
                <View className="min-w-0 flex-1 gap-0.5">
                  <Text className="font-mono text-xs">{name}</Text>
                  <Text className="text-sm text-muted-foreground">{t(description)}</Text>
                </View>
                <Text className="text-xs text-muted-foreground">{t("modules.included")}</Text>
              </View>
            ))}
          </View>
        </CardContent>
      ) : null}
    </Card>
  );
}
