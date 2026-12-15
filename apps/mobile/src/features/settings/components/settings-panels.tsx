import type * as React from "react";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Link } from "expo-router";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { useSurfaceTranslations } from "@/lib/translations";
import type { SettingsUser } from "../model";
import type { ProfileForm } from "../use-profile-form";
import type { PasswordForm } from "../use-password-form";
import type { TwoFactorSettings } from "../use-two-factor-settings";
import type { IdentitySessions } from "../use-identity-sessions";
import { SettingsSections } from "./settings-sections";
import { SafetySection } from "../safety-section";

export interface SettingsPanelsProps {
  user: SettingsUser;
  profile: ProfileForm;
  password: PasswordForm;
  twoFactor: TwoFactorSettings;
  sessions: IdentitySessions;
  contactsLabel: string;
  developerLabel: string;
  statementsLabel: string;
  forgotPasswordLabel: string;
  dangerZone: React.ReactNode;
}

export function SettingsPanels({
  user,
  profile,
  password,
  twoFactor,
  sessions,
  contactsLabel,
  developerLabel,
  statementsLabel,
  forgotPasswordLabel,
  dangerZone,
}: SettingsPanelsProps): React.JSX.Element {
  const t = useSurfaceTranslations("settings");
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView
      className="flex-1 bg-background"
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        className="flex-1 bg-background"
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingBottom: insets.bottom }}
      >
        <View className="w-full max-w-[760px] self-center gap-5 p-5">
          <View className="gap-1">
            <Text className="text-xs font-semibold text-primary">{t("native.kicker")}</Text>
            <Text className="text-3xl font-bold">{t("title")}</Text>
            <Text className="text-sm text-muted-foreground">{t("description")}</Text>
          </View>
          <View className="flex-row flex-wrap gap-2">
            <Link href="/workspace" asChild>
              <Button variant="outline">
                <Text>{t("native.organizations")}</Text>
              </Button>
            </Link>
            {user.role === "admin" || user.role === "superAdmin" ? (
              <Link href="/admin" asChild>
                <Button variant="outline">
                  <Text>{t("admin")}</Text>
                </Button>
              </Link>
            ) : null}
          </View>
          <SettingsSections
            user={user}
            profile={profile}
            password={password}
            twoFactor={twoFactor}
            sessions={sessions}
            contactsLabel={contactsLabel}
            developerLabel={developerLabel}
            statementsLabel={statementsLabel}
            forgotPasswordLabel={forgotPasswordLabel}
          />
          <SafetySection />
          {dangerZone}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
