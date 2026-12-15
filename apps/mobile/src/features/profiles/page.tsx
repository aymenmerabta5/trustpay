"use client";
import type * as React from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  RefreshControl,
  ScrollView,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Link } from "expo-router";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/text";
import { usePlatformI18n } from "@/lib/i18n";
import { useSurfaceTranslations } from "@/lib/translations";
import { KycSectionView } from "./components/kyc-section";
import { ProfileIdentityView } from "./components/profile-workspace";
import { SecuritySectionView } from "./components/security-section";
import { SignInRequired } from "./components/sign-in-required";
import { createProfilesTranslate, isAdminRole, profileInitials } from "./model";
import {
  useMyProfileQuery,
  useProfileAccountQuery,
  useProfileSessionState,
  useRefreshTrustpayProfiles,
  type UserProfile,
} from "./queries";
import { useKycWorkspace } from "./use-kyc-workspace";
import { useProfileWorkspace } from "./use-profile-workspace";
import { useSecurityCenter } from "./use-security-center";

export function ProfilesProfilePage(): React.JSX.Element {
  const { locale } = usePlatformI18n();
  const t = createProfilesTranslate(locale);
  const session = useProfileSessionState();
  const profileQuery = useMyProfileQuery();
  if (session.isPending) {
    return (
      <View className="flex-1 items-center justify-center">
        <ActivityIndicator accessibilityLabel={t("loading")} />
      </View>
    );
  }
  if (!session.signedIn) return <SignInRequired />;
  if (profileQuery.isPending) {
    return (
      <View className="flex-1 items-center justify-center">
        <ActivityIndicator accessibilityLabel={t("loading")} />
      </View>
    );
  }
  if (!profileQuery.data) {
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
  return <ProfilePanels key={profileQuery.data.userId} profile={profileQuery.data} />;
}

function ProfilePanels({ profile }: { profile: UserProfile }): React.JSX.Element {
  const { locale } = usePlatformI18n();
  const t = createProfilesTranslate(locale);
  const settingsT = useSurfaceTranslations("settings");
  const insets = useSafeAreaInsets();
  const { refreshing, refresh } = useRefreshTrustpayProfiles();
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
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
      >
        <View className="w-full max-w-[760px] self-center gap-5 p-5">
          <View className="gap-1">
            <Text accessibilityRole="header" className="text-3xl font-bold">
              {settingsT("profileTitle")}
            </Text>
            <Text className="text-sm text-muted-foreground">{settingsT("profileDescription")}</Text>
          </View>
          <AccountSummary />
          <IdentitySection profile={profile} />
          <KycSection />
          <SecuritySection />
          <Link href="/contacts" asChild>
            <Button variant="outline">
              <Text>{t("contactsTitle")}</Text>
            </Button>
          </Link>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function AccountSummary(): React.JSX.Element {
  const { locale } = usePlatformI18n();
  const t = createProfilesTranslate(locale);
  const account = useProfileAccountQuery();
  if (account.isPending) return <Skeleton className="h-24 w-full" />;
  if (account.error || !account.user) {
    return (
      <Card>
        <CardContent className="gap-2 pt-4">
          <Text className="text-sm text-muted-foreground">{t("genericError")}</Text>
          <Button size="sm" variant="outline" onPress={account.retry}>
            {t("retry")}
          </Button>
        </CardContent>
      </Card>
    );
  }
  const user = account.user;
  return (
    <Card>
      <CardContent className="flex-row items-center gap-3 pt-4">
        <View className="size-14 shrink-0 items-center justify-center rounded-2xl bg-muted">
          <Text className="text-lg font-semibold text-muted-foreground">
            {profileInitials(user.name, user.email)}
          </Text>
        </View>
        <View className="min-w-0 flex-1 gap-1">
          <Text className="text-lg font-semibold" numberOfLines={1}>
            {user.name ?? t("nameNotSet")}
          </Text>
          <Text className="text-sm text-muted-foreground" numberOfLines={1}>
            {user.email}
          </Text>
          <Badge variant="secondary" className="self-start">
            {user.role ?? "user"}
          </Badge>
        </View>
        {isAdminRole(user.role) ? (
          <Link href="/admin" asChild>
            <Button size="sm" variant="outline">
              <Text>{t("adminConsole")}</Text>
            </Button>
          </Link>
        ) : null}
      </CardContent>
    </Card>
  );
}

function IdentitySection({ profile }: { profile: UserProfile }): React.JSX.Element {
  return (
    <IdentityForm
      key={profile.userId}
      initial={{
        username: profile.username ?? "",
        displayName: profile.displayName ?? "",
        phone: profile.phone ?? "",
        locale: profile.locale,
        avatarSet: profile.avatarStorageObjectId !== null,
      }}
    />
  );
}

function IdentityForm({
  initial,
}: {
  initial: {
    username: string;
    displayName: string;
    phone: string;
    locale: string;
    avatarSet: boolean;
  };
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
