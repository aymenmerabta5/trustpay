"use client";
import type * as React from "react";
import { View } from "react-native";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import { usePlatformI18n } from "@/lib/i18n";
import { PROFILE_LOCALES, createProfilesTranslate, type ProfileLocale } from "../model";
import type { ProfileWorkspace } from "../use-profile-workspace";

export function ProfileIdentityView({
  username,
  displayName,
  phone,
  locale: selectedLocale,
  setUsername,
  setDisplayName,
  setPhone,
  setLocale,
  pending,
  saved,
  error,
  avatarSet,
  clearAvatar,
  save,
}: ProfileWorkspace): React.JSX.Element {
  const { locale } = usePlatformI18n();
  const t = createProfilesTranslate(locale);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("identityTitle")}</CardTitle>
        <CardDescription>{t("identityDescription")}</CardDescription>
      </CardHeader>
      <CardContent className="gap-3">
        {error ? (
          <Alert accessibilityRole="alert" variant="destructive">
            <AlertTitle>{t("errorTitle")}</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
        {saved ? (
          <Alert accessibilityRole="alert" accessibilityLiveRegion="polite">
            <AlertTitle>{t("saved")}</AlertTitle>
          </Alert>
        ) : null}
        <Text className="text-sm font-medium">{t("usernameLabel")}</Text>
        <Input
          value={username}
          onChangeText={setUsername}
          placeholder={t("usernamePlaceholder")}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="username"
          textContentType="username"
          maxLength={32}
          editable={!pending}
          accessibilityLabel={t("usernameLabel")}
          style={{ writingDirection: "ltr" }}
        />
        <Text className="text-sm text-muted-foreground">{t("usernameHint")}</Text>
        <Text className="text-sm font-medium">{t("displayNameLabel")}</Text>
        <Input
          value={displayName}
          onChangeText={setDisplayName}
          autoComplete="name"
          textContentType="name"
          maxLength={160}
          editable={!pending}
          accessibilityLabel={t("displayNameLabel")}
        />
        <Text className="text-sm font-medium">{t("phoneLabel")}</Text>
        <Input
          value={phone}
          onChangeText={setPhone}
          keyboardType="phone-pad"
          autoComplete="tel"
          textContentType="telephoneNumber"
          maxLength={32}
          editable={!pending}
          accessibilityLabel={t("phoneLabel")}
          style={{ writingDirection: "ltr" }}
        />
        <Text className="text-sm font-medium">{t("localeLabel")}</Text>
        <View accessibilityRole="radiogroup" className="flex-row flex-wrap gap-2">
          {PROFILE_LOCALES.map((option) => (
            <Button
              key={option.value}
              size="sm"
              variant={selectedLocale === option.value ? "default" : "outline"}
              accessibilityRole="radio"
              accessibilityState={{ selected: selectedLocale === option.value }}
              accessibilityLabel={option.label}
              disabled={pending}
              onPress={() => setLocale(option.value as ProfileLocale)}
            >
              {option.label}
            </Button>
          ))}
        </View>
        <View className="gap-2 rounded-lg border border-border p-3">
          <View className="flex-row flex-wrap items-center gap-2">
            <Text className="text-sm font-medium">{t("avatarLabel")}</Text>
            {avatarSet ? <Badge variant="secondary">{t("avatarSet")}</Badge> : null}
          </View>
          <Text className="text-sm text-muted-foreground">{t("avatarUploadUnavailable")}</Text>
          {avatarSet ? (
            <Button variant="outline" size="sm" disabled={pending} onPress={clearAvatar}>
              {t("clearAvatar")}
            </Button>
          ) : null}
        </View>
        <Button disabled={pending} isLoading={pending} onPress={save}>
          {t(pending ? "saving" : "save")}
        </Button>
      </CardContent>
    </Card>
  );
}
