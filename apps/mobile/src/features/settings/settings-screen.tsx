import type * as React from "react";
import { ActivityIndicator, View } from "react-native";
import { Link } from "expo-router";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { usePlatformI18n } from "@/lib/i18n";
import { useSurfaceTranslations } from "@/lib/translations";
import { createProfilesTranslate } from "@/features/profiles/model";
import { useDeveloperT } from "@/features/developer/use-developer-translations";
import { DangerZoneCard } from "@/features/account-deletion/account-deletion";
import { useSettingsIdentityQuery } from "./queries";
import { useProfileForm } from "./use-profile-form";
import { usePasswordForm } from "./use-password-form";
import { useTwoFactorSettings } from "./use-two-factor-settings";
import { useIdentitySessions } from "./use-identity-sessions";
import { SettingsPanels } from "./components/settings-panels";
import type { SettingsUser } from "./model";

export function SettingsScreen(): React.JSX.Element {
  const identity = useSettingsIdentityQuery();
  const t = useSurfaceTranslations("settings");
  const errors = useSurfaceTranslations("errors");
  const common = useSurfaceTranslations("common");
  if (identity.isPending)
    return (
      <View className="flex-1 items-center justify-center">
        <ActivityIndicator accessibilityLabel={common("loading")} />
      </View>
    );
  if (!identity.user)
    return identity.error ? (
      <View className="flex-1 items-center justify-center gap-3 p-6">
        <Alert accessibilityRole="alert" variant="destructive">
          <AlertTitle>{errors("genericTitle")}</AlertTitle>
          <AlertDescription>{errors("genericDescription")}</AlertDescription>
        </Alert>
        <Button onPress={() => void identity.refresh()}>
          <Text>{common("retry")}</Text>
        </Button>
      </View>
    ) : (
      <View className="flex-1 items-center justify-center gap-3 p-6">
        <Text className="text-2xl font-bold">{t("native.signInRequired")}</Text>
        <Link href="/auth/sign-in" asChild>
          <Button>
            <Text>{t("native.signIn")}</Text>
          </Button>
        </Link>
      </View>
    );
  return <SettingsContent key={identity.user.id + ":" + identity.sessionId} user={identity.user} />;
}

function SettingsContent({ user }: { user: SettingsUser }): React.JSX.Element {
  const t = useSurfaceTranslations("settings");
  const { locale } = usePlatformI18n();
  const profilesT = createProfilesTranslate(locale);
  const developerT = useDeveloperT();
  const profile = useProfileForm(user.name ?? "");
  const password = usePasswordForm();
  const twoFactor = useTwoFactorSettings();
  const sessions = useIdentitySessions({});
  return (
    <SettingsPanels
      user={user}
      profile={profile}
      password={password}
      twoFactor={twoFactor}
      sessions={sessions}
      contactsLabel={profilesT("contactsTitle")}
      developerLabel={developerT("title")}
      statementsLabel={developerT("statements.title")}
      forgotPasswordLabel={t("native.forgotPassword")}
      dangerZone={<DangerZoneCard />}
    />
  );
}
