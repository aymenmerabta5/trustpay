"use client";
import type * as React from "react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { contactSubtitle, contactTitle } from "../model";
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
  const t = useTranslations("profiles");
  const subtitle = contactSubtitle(contact);
  return (
    <li className="flex flex-col gap-2 rounded-lg border border-border px-3 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="min-w-0 flex-1 truncate font-medium" dir="auto">
          {contactTitle(contact)}
        </span>
        {contact.isTrusted && !contact.isBlocked ? (
          <Badge variant="secondary">{t("trusted")}</Badge>
        ) : null}
        {contact.isBlocked ? <Badge variant="destructive">{t("blocked")}</Badge> : null}
      </div>
      {subtitle ? (
        <span className="text-sm text-muted-foreground" dir="auto">
          {subtitle}
        </span>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {!contact.isBlocked ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={pending}
            onClick={() => toggleTrusted(contact)}
          >
            {contact.isTrusted ? t("makeUntrusted") : t("makeTrusted")}
          </Button>
        ) : null}
        {contact.contactUserId && contact.isBlocked ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={pending}
            onClick={() => unblock(contact.contactUserId!)}
          >
            {t("unblock")}
          </Button>
        ) : null}
        {contact.contactUserId && !contact.isBlocked ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={pending}
            onClick={() => block(contact.contactUserId!)}
          >
            {t("block")}
          </Button>
        ) : null}
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={pending}
          onClick={() => remove(contact.id)}
        >
          {t("remove")}
        </Button>
      </div>
    </li>
  );
}
