"use client";
import type * as React from "react";
import { Text, View } from "react-native";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { usePlatformI18n } from "@/lib/i18n";
import { contactSubtitle, contactTitle, createProfilesTranslate } from "../model";
import type { ContactItem } from "../queries";

export function ContactRow({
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
          <Text numberOfLines={1} className="flex-1 text-base font-semibold">
            {contactTitle(contact)}
          </Text>
          {contact.isTrusted && !contact.isBlocked ? (
            <Badge variant="secondary">{t("trusted")}</Badge>
          ) : null}
          {contact.isBlocked ? <Badge variant="destructive">{t("blocked")}</Badge> : null}
        </View>
        {subtitle ? <Text className="text-sm text-muted-foreground">{subtitle}</Text> : null}
        <View className="flex-row flex-wrap gap-2">
          {!contact.isBlocked ? (
            <Button
              size="sm"
              variant="outline"
              disabled={pending}
              onPress={() => toggleTrusted(contact)}
            >
              {contact.isTrusted ? t("makeUntrusted") : t("makeTrusted")}
            </Button>
          ) : null}
          {contact.contactUserId && contact.isBlocked ? (
            <Button
              size="sm"
              variant="outline"
              disabled={pending}
              onPress={() => unblock(contact.contactUserId!)}
            >
              {t("unblock")}
            </Button>
          ) : null}
          {contact.contactUserId && !contact.isBlocked ? (
            <Button
              size="sm"
              variant="outline"
              disabled={pending}
              onPress={() => block(contact.contactUserId!)}
            >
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
