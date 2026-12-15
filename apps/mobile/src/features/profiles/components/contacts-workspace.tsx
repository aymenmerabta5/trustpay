"use client";
import type * as React from "react";
import { RefreshControl, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { usePlatformI18n } from "@/lib/i18n";
import { contactTitle, createProfilesTranslate } from "../model";
import type { ContactsWorkspace } from "../use-contacts-workspace";
import { ContactRow } from "./contact-row";

export function ContactsWorkspaceView({
  identifier,
  label,
  isTrusted,
  setIdentifier,
  setLabel,
  setIsTrusted,
  contacts,
  recents,
  loading,
  pending,
  error,
  add,
  toggleTrusted,
  remove,
  block,
  unblock,
  refreshing,
  refresh,
  retry,
}: ContactsWorkspace): React.JSX.Element {
  const { locale } = usePlatformI18n();
  const t = createProfilesTranslate(locale);
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      className="flex-1 bg-background"
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      automaticallyAdjustKeyboardInsets
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
      contentContainerStyle={{ paddingBottom: insets.bottom }}
    >
      <View className="gap-4 p-5">
        <Card>
          <CardHeader>
            <CardTitle>{t("contactsTitle")}</CardTitle>
            <CardDescription>{t("contactsDescription")}</CardDescription>
          </CardHeader>
          <CardContent className="gap-3">
            {error ? (
              <Alert accessibilityRole="alert" variant="destructive">
                <AlertTitle>{t("errorTitle")}</AlertTitle>
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}
            {error ? (
              <Button variant="outline" disabled={pending} onPress={retry}>
                {t("retry")}
              </Button>
            ) : null}
            <Text className="text-sm font-medium">{t("identifierLabel")}</Text>
            <Input
              accessibilityLabel={t("identifierLabel")}
              value={identifier}
              onChangeText={setIdentifier}
              placeholder={t("identifierPlaceholder")}
              autoCapitalize="none"
              autoCorrect={false}
              maxLength={255}
              editable={!pending}
            />
            <Text className="text-sm font-medium">{t("contactLabelLabel")}</Text>
            <Input
              accessibilityLabel={t("contactLabelLabel")}
              value={label}
              onChangeText={setLabel}
              maxLength={120}
              editable={!pending}
            />
            <Button
              variant={isTrusted ? "default" : "outline"}
              accessibilityState={{ selected: isTrusted }}
              disabled={pending}
              onPress={() => setIsTrusted(!isTrusted)}
            >
              {isTrusted ? t("trusted") : t("trustedLabel")}
            </Button>
            <Button disabled={pending || !identifier.trim()} isLoading={pending} onPress={add}>
              {pending ? t("addingContact") : t("addContact")}
            </Button>
          </CardContent>
        </Card>
        {recents.length > 0 ? (
          <View className="gap-2">
            <Text className="text-base font-semibold">{t("recentsTitle")}</Text>
            <View className="flex-row flex-wrap gap-2">
              {recents.map((contact) => (
                <Badge key={contact.id} variant="secondary">
                  {contactTitle(contact)}
                </Badge>
              ))}
            </View>
          </View>
        ) : null}
        {loading ? (
          <Skeleton className="h-24 w-full" />
        ) : contacts.length === 0 ? (
          <Card>
            <CardHeader>
              <CardTitle>{t("contactsTitle")}</CardTitle>
              <CardDescription>{t("contactsEmpty")}</CardDescription>
            </CardHeader>
          </Card>
        ) : (
          contacts.map((contact) => (
            <ContactRow
              key={contact.id}
              contact={contact}
              pending={pending}
              toggleTrusted={toggleTrusted}
              remove={remove}
              block={block}
              unblock={unblock}
            />
          ))
        )}
      </View>
    </ScrollView>
  );
}
