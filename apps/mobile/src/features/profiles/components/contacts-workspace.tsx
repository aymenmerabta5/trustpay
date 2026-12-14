"use client";
import type * as React from "react";
import { ScrollView, Text, View } from "react-native";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { usePlatformI18n } from "@/lib/i18n";
import { contactSubtitle, contactTitle, createProfilesTranslate } from "../model";
import type { ContactsWorkspace } from "../use-contacts-workspace";
import type { ContactItem } from "../queries";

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
}: ContactsWorkspace): React.JSX.Element {
  const { locale } = usePlatformI18n();
  const t = createProfilesTranslate(locale);
  return (
    <ScrollView className="flex-1 bg-background">
      <View className="gap-4 p-5">
        <Card>
          <CardHeader>
            <CardTitle>{t("contactsTitle")}</CardTitle>
            <CardDescription>{t("contactsDescription")}</CardDescription>
          </CardHeader>
          <CardContent className="gap-3">
            {error ? (
              <Alert variant="destructive">
                <AlertTitle>{t("errorTitle")}</AlertTitle>
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}
            <Text className="text-sm font-medium">{t("identifierLabel")}</Text>
            <Input
              value={identifier}
              onChangeText={setIdentifier}
              placeholder={t("identifierPlaceholder")}
              autoCapitalize="none"
              autoCorrect={false}
              maxLength={255}
              editable={!pending}
            />
            <Text className="text-sm font-medium">{t("contactLabelLabel")}</Text>
            <Input value={label} onChangeText={setLabel} maxLength={120} editable={!pending} />
            <Button
              variant={isTrusted ? "default" : "outline"}
              disabled={pending}
              onPress={() => setIsTrusted(!isTrusted)}
            >
              {isTrusted ? t("trusted") : t("trustedLabel")}
            </Button>
            <Button disabled={pending || !identifier.trim()} isLoading={pending} onPress={add}>
              {t("addContact")}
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

function ContactRow({
  contact,
  pending,
  toggleTrusted,
  remove,
  block,
  unblock,
}: {
  contact: ContactItem;
  pending: boolean;
  toggleTrusted(contact: ContactItem): void;
  remove(contactId: string): void;
  block(contactUserId: string): void;
  unblock(contactUserId: string): void;
}): React.JSX.Element {
  const { locale } = usePlatformI18n();
  const t = createProfilesTranslate(locale);
  const subtitle = contactSubtitle(contact);
  return (
    <Card>
      <CardContent className="gap-2 pt-4">
        <View className="flex-row flex-wrap items-center gap-2">
          <Text className="flex-1 text-base font-semibold">{contactTitle(contact)}</Text>
          {contact.isTrusted && !contact.isBlocked ? (
            <Badge variant="secondary">{t("trusted")}</Badge>
          ) : null}
          {contact.isBlocked ? <Badge variant="destructive">{t("blocked")}</Badge> : null}
        </View>
        {subtitle ? <Text className="text-sm text-muted-foreground">{subtitle}</Text> : null}
        <View className="flex-row flex-wrap gap-2">
          {!contact.isBlocked ? (
            <Button size="sm" variant="outline" disabled={pending} onPress={() => toggleTrusted(contact)}>
              {contact.isTrusted ? t("makeUntrusted") : t("makeTrusted")}
            </Button>
          ) : null}
          {contact.contactUserId && contact.isBlocked ? (
            <Button size="sm" variant="outline" disabled={pending} onPress={() => unblock(contact.contactUserId!)}>
              {t("unblock")}
            </Button>
          ) : null}
          {contact.contactUserId && !contact.isBlocked ? (
            <Button size="sm" variant="outline" disabled={pending} onPress={() => block(contact.contactUserId!)}>
              {t("block")}
            </Button>
          ) : null}
          <Button size="sm" variant="ghost" disabled={pending} onPress={() => remove(contact.id)}>
            {t("remove")}
          </Button>
        </View>
      </CardContent>
    </Card>
  );
}
