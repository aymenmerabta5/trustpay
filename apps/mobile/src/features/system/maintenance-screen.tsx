import type * as React from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from "react-native";
import { Link } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Text } from "@/components/ui/text";
import { useTranslations } from "@/lib/i18n";
import {
  MAINTENANCE_TOKEN_MAX_LENGTH,
  isMaintenanceTokenWellFormed,
  type MaintenanceAccessOutcome,
} from "./model";
import { useMaintenanceAccess } from "./use-maintenance-access";

export function MaintenanceScreen(): React.JSX.Element {
  const insets = useSafeAreaInsets();
  const tErrors = useTranslations("errors");
  const { t, form, expanded, outcome, clearOutcome, toggleExpanded, submit } =
    useMaintenanceAccess();

  const outcomeCopy: Record<
    MaintenanceAccessOutcome["kind"],
    { title: string; description: string } | null
  > = {
    success: null,
    invalid: {
      title: tErrors("forbiddenTitle"),
      description: t("maintenanceAccess.invalidToken"),
    },
    "rate-limited": {
      title: tErrors("genericTitle"),
      description: t("maintenanceAccess.rateLimited"),
    },
    unavailable: {
      title: tErrors("genericTitle"),
      description: t("maintenanceAccess.unavailable"),
    },
    inactive: {
      title: tErrors("notFoundTitle"),
      description: t("maintenanceAccess.inactive"),
    },
    network: {
      title: tErrors("genericTitle"),
      description: t("maintenanceAccess.network"),
    },
    error: {
      title: tErrors("genericTitle"),
      description:
        outcome?.kind === "error"
          ? t("maintenanceAccess.error") + " (" + String(outcome.status) + ")"
          : t("maintenanceAccess.error"),
    },
  };
  const copy = outcome ? outcomeCopy[outcome.kind] : null;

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

          <View className="mt-4 overflow-hidden rounded-lg border border-border bg-card">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={tErrors("maintenance.administratorAccess")}
              accessibilityState={{ expanded }}
              onPress={toggleExpanded}
              className="flex-row items-center justify-between px-5 py-4"
            >
              <Text className="text-sm font-medium">
                {tErrors("maintenance.administratorAccess")}
              </Text>
              <Text className="text-lg text-muted-foreground">{expanded ? "−" : "+"}</Text>
            </Pressable>
            {expanded ? (
              <View className="gap-3 border-t border-border p-5">
                <Text className="text-xs text-muted-foreground">{t("maintenanceAccess.hint")}</Text>
                <form.Field name="token">
                  {(field) => (
                    <View className="gap-2">
                      <Text className="text-sm font-medium">
                        {tErrors("maintenance.accessLabel")}
                      </Text>
                      <Input
                        accessibilityLabel={tErrors("maintenance.accessLabel")}
                        value={field.state.value}
                        onChangeText={(value) => {
                          field.handleChange(value);
                          clearOutcome();
                        }}
                        onBlur={field.handleBlur}
                        placeholder={tErrors("maintenance.accessLabel")}
                        secureTextEntry
                        maxLength={MAINTENANCE_TOKEN_MAX_LENGTH}
                        autoCapitalize="none"
                        autoCorrect={false}
                        autoComplete="off"
                        textContentType="none"
                      />
                    </View>
                  )}
                </form.Field>
                <form.Subscribe selector={(state) => state.errorMap.onSubmit}>
                  {(error) =>
                    error ? (
                      <Text accessibilityRole="alert" className="text-sm text-destructive">
                        {String(error)}
                      </Text>
                    ) : null
                  }
                </form.Subscribe>
                <form.Subscribe
                  selector={(state) => [state.values.token, state.isSubmitting] as const}
                >
                  {([token, isSubmitting]) => (
                    <Button
                      isLoading={isSubmitting}
                      disabled={isSubmitting || !isMaintenanceTokenWellFormed(token)}
                      onPress={submit}
                    >
                      <Text>{tErrors("maintenance.accessAction")}</Text>
                    </Button>
                  )}
                </form.Subscribe>
                {copy ? (
                  <Alert variant="destructive" accessibilityLiveRegion="assertive">
                    <AlertTitle>{copy.title}</AlertTitle>
                    <AlertDescription>{copy.description}</AlertDescription>
                  </Alert>
                ) : null}
              </View>
            ) : null}
          </View>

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
