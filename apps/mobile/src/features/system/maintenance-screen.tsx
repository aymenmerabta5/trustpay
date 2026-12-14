import type * as React from "react";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import { Link } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { useTranslations } from "@/lib/i18n";
import { MaintenanceAccessPanel } from "./maintenance-access-panel";
import { useMaintenanceAccess } from "./use-maintenance-access";

export function MaintenanceScreen(): React.JSX.Element {
  const insets = useSafeAreaInsets();
  const tErrors = useTranslations("errors");
  const access = useMaintenanceAccess();

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      className="flex-1 bg-background"
    >
      <ScrollView
        className="flex-1"
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 24) }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        showsVerticalScrollIndicator={false}
      >
        <View className="w-full max-w-lg self-center gap-3 px-5 py-10">
          <Text className="text-sm font-medium text-muted-foreground">
            {tErrors("maintenance.status")}
          </Text>
          <Text accessibilityRole="header" className="text-3xl font-semibold tracking-tight">
            {tErrors("maintenance.title")}
          </Text>
          <Text className="text-sm leading-6 text-muted-foreground">
            {tErrors("maintenance.description")}
          </Text>

          <MaintenanceAccessPanel access={access} />

          <Link href="/" asChild>
            <Button variant="outline" className="mt-2 self-start">
              <Text>{tErrors("backHome")}</Text>
            </Button>
          </Link>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
