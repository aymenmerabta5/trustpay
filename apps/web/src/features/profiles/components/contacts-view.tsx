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
import { contactTitle } from "../model";
import type { ContactsWorkspace } from "../use-contacts-workspace";
import { ContactRow } from "./contact-row";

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
                  <field.TextField
                    label={t("contactLabelLabel")}
                    maxLength={120}
                    disabled={pending}
                  />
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
