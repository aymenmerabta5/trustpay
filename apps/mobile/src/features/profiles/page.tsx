"use client";
import type * as React from "react";
import { ActivityIndicator, ScrollView, View } from "react-native";
import { Link } from "expo-router";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { usePlatformI18n } from "@/lib/i18n";
import { KycSectionView } from "./components/kyc-section";
import { ProfileIdentityView } from "./components/profile-workspace";
import { SecuritySectionView } from "./components/security-section";
import { createProfilesTranslate } from "./model";
import { useMyProfileQuery } from "./queries";
import { useKycWorkspace } from "./use-kyc-workspace";
import { useProfileWorkspace } from "./use-profile-workspace";
import { useSecurityCenter } from "./use-security-center";

export function ProfilesProfilePage(): React.JSX.Element {
  const { locale } = usePlatformI18n();
  const t = createProfilesTranslate(locale);
  const profileQuery = useMyProfileQuery();
  if (profileQuery.isPending) {
    return (
      <View className="flex-1 items-center justify-center">
        <ActivityIndicator />
      </View>
    );
  }
  if (profileQuery.error || !profileQuery.data) {
    return (
      <View className="flex-1 items-center justify-center gap-3 p-6">
        <Alert accessibilityRole="alert" variant="destructive">
          <AlertTitle>{t("errorTitle")}</AlertTitle>
          <AlertDescription>{t("genericError")}</AlertDescription>
        </Alert>
        <Button onPress={() => void profileQuery.refetch()}>{t("retry")}</Button>
      </View>
    );
  }
  return <ProfilePanels key={profileQuery.data.userId} />;
}

function ProfilePanels(): React.JSX.Element {
  const { locale } = usePlatformI18n();
  const t = createProfilesTranslate(locale);
  return (
    <ScrollView className="flex-1 bg-background" contentInsetAdjustmentBehavior="automatic">
      <View className="w-full max-w-[760px] self-center gap-5 p-5">
        <Text className="text-3xl font-bold">{t("identityTitle")}</Text>
        <IdentitySection />
        <KycSection />
        <SecuritySection />
        <Link href="/contacts" asChild>
          <Button variant="outline">
            <Text>{t("contactsTitle")}</Text>
          </Button>
        </Link>
      </View>
    </ScrollView>
  );
}

function IdentitySection(): React.JSX.Element {
  const profileQuery = useMyProfileQuery();
  const initial = profileQuery.data;
  if (!initial) return <ActivityIndicator />;
  return (
    <IdentityForm
      key={initial.userId}
      initial={{
        username: initial.username ?? "",
        displayName: initial.displayName ?? "",
        phone: initial.phone ?? "",
      }}
    />
  );
}

function IdentityForm({
  initial,
}: {
  initial: { username: string; displayName: string; phone: string };
}): React.JSX.Element {
  const workspace = useProfileWorkspace(initial);
  return <ProfileIdentityView {...workspace} />;
}

function KycSection(): React.JSX.Element {
  const workspace = useKycWorkspace();
  return <KycSectionView {...workspace} />;
}

function SecuritySection(): React.JSX.Element {
  const workspace = useSecurityCenter();
  return <SecuritySectionView {...workspace} />;
}
