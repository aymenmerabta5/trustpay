"use client";
import type * as React from "react";
import { Text, View } from "react-native";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { usePlatformI18n } from "@/lib/i18n";
import { createProfilesTranslate } from "../model";
import type { ProfileWorkspace } from "../use-profile-workspace";

export function ProfileIdentityView({
  username,
  displayName,
  phone,
  setUsername,
  setDisplayName,
  setPhone,
  pending,
  error,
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
          <Alert variant="destructive">
            <AlertTitle>{t("errorTitle")}</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
        <Text className="text-sm font-medium">{t("usernameLabel")}</Text>
        <Input
          value={username}
          onChangeText={setUsername}
          placeholder={t("usernamePlaceholder")}
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={32}
          editable={!pending}
        />
        <Text className="text-sm text-muted-foreground">{t("usernameHint")}</Text>
        <Text className="text-sm font-medium">{t("displayNameLabel")}</Text>
        <Input
          value={displayName}
          onChangeText={setDisplayName}
          maxLength={160}
          editable={!pending}
        />
        <Text className="text-sm font-medium">{t("phoneLabel")}</Text>
        <Input
          value={phone}
          onChangeText={setPhone}
          keyboardType="phone-pad"
          maxLength={32}
          editable={!pending}
        />
        <Button disabled={pending || !username.trim()} isLoading={pending} onPress={save}>
          {t("save")}
        </Button>
        <View>
          <Text className="text-sm text-muted-foreground">{t("avatarHint")}</Text>
        </View>
      </CardContent>
    </Card>
  );
}
