"use client";
import type * as React from "react";
import { useTranslations } from "next-intl";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FieldGroup } from "@/components/ui/field";
import { Form } from "@/components/ui/form";
import { Skeleton } from "@/components/ui/skeleton";
import { contactSubtitle, contactTitle } from "../model";
import type { ContactsWorkspace } from "../use-contacts-workspace";
import type { ContactItem } from "../queries";

export function ContactsView({
  form,
  contacts,
  recents,
  loading,
  pending,
  error,
  toggleTrusted,
  remove,
  block,
  unblock,
  retry,
}: ContactsWorkspace): React.JSX.Element {
  const t = useTranslations("profiles");
  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">{t("contactsTitle")}</CardTitle>
        <CardDescription className="max-w-[65ch]">{t("contactsDescription")}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        {error ? (
          <Alert variant="destructive" role="alert">
            <AlertTitle>{t("errorTitle")}</AlertTitle>
            <AlertDescription className="flex flex-col items-start gap-3">
              {error}
              <Button type="button" size="sm" variant="outline" disabled={pending} onClick={retry}>
                {t("retry")}
              </Button>
            </AlertDescription>
          </Alert>
        ) : null}
        <form.AppForm>
          <Form form={form} className="flex max-w-xl flex-col gap-5">
            <FieldGroup>
              <form.AppField name="identifier">
                {(field) => (
                  <field.TextField
                    label={t("identifierLabel")}
                    placeholder={t("identifierPlaceholder")}
                    maxLength={255}
                    disabled={pending}
                  />
                )}
              </form.AppField>
              <form.AppField name="label">
                {(field) => (
                  <field.TextField label={t("contactLabelLabel")} maxLength={120} disabled={pending} />
                )}
              </form.AppField>
              <form.AppField name="isTrusted">
                {(field) => <field.CheckboxField label={t("trustedLabel")} />}
              </form.AppField>
            </FieldGroup>
            <form.SubmitButton className="w-auto self-start" pendingLabel={t("addingContact")}>
              {t("addContact")}
            </form.SubmitButton>
          </Form>
        </form.AppForm>
        {recents.length > 0 ? (
          <section aria-label={t("recentsTitle")} className="flex flex-col gap-2">
            <h3 className="text-sm font-medium">{t("recentsTitle")}</h3>
            <div className="flex flex-wrap gap-2">
              {recents.map((contact) => (
                <Badge key={contact.id} variant="secondary">
                  {contactTitle(contact)}
                </Badge>
              ))}
            </div>
          </section>
        ) : null}
        {loading ? (
          <Skeleton className="h-24 w-full" />
        ) : contacts.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("contactsEmpty")}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {contacts.map((contact) => (
              <ContactRow
                key={contact.id}
                contact={contact}
                pending={pending}
                toggleTrusted={toggleTrusted}
                remove={remove}
                block={block}
                unblock={unblock}
              />
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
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
