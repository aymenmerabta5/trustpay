"use client";
import type * as React from "react";
import { useTranslations } from "next-intl";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Form } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import type { ProfileWorkspace } from "../use-profile-workspace";

export function ProfileIdentityView({
  form,
  pending,
  error,
  avatarFileName,
  avatarSet,
  onAvatarFile,
  clearAvatar,
}: ProfileWorkspace): React.JSX.Element {
  const t = useTranslations("profiles");
  const localeOptions = [
    { label: "English", value: "en" },
    { label: "Français", value: "fr" },
    { label: "العربية", value: "ar" },
  ] as const;
  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">{t("identityTitle")}</CardTitle>
        <CardDescription className="max-w-[65ch]">{t("identityDescription")}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        {error ? (
          <Alert variant="destructive" role="alert">
            <AlertTitle>{t("errorTitle")}</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
        <form.AppForm>
          <Form form={form} className="flex max-w-xl flex-col gap-5">
            <FieldGroup>
              <form.AppField name="username">
                {(field) => (
                  <field.TextField
                    label={t("usernameLabel")}
                    description={t("usernameHint")}
                    placeholder={t("usernamePlaceholder")}
                    maxLength={32}
                    disabled={pending}
                  />
                )}
              </form.AppField>
              <form.AppField name="displayName">
                {(field) => (
                  <field.TextField
                    label={t("displayNameLabel")}
                    maxLength={160}
                    disabled={pending}
                  />
                )}
              </form.AppField>
              <form.AppField name="phone">
                {(field) => (
                  <field.TextField
                    label={t("phoneLabel")}
                    type="tel"
                    autoComplete="tel"
                    maxLength={32}
                    disabled={pending}
                  />
                )}
              </form.AppField>
              <form.AppField name="locale">
                {(field) => (
                  <field.SelectField
                    label={t("localeLabel")}
                    options={localeOptions}
                    disabled={pending}
                  />
                )}
              </form.AppField>
              <Field>
                <FieldLabel htmlFor="trustpay-avatar">{t("avatarLabel")}</FieldLabel>
                <p className="text-sm text-muted-foreground">{t("avatarHint")}</p>
                <Input
                  id="trustpay-avatar"
                  type="file"
                  accept="image/*"
                  disabled={pending}
                  onChange={(event) => onAvatarFile(event.target.files?.[0] ?? null)}
                />
                {avatarFileName ? (
                  <p className="text-sm text-muted-foreground" dir="auto">
                    {avatarFileName}
                  </p>
                ) : avatarSet ? (
                  <Badge variant="secondary" className="w-fit">
                    {t("avatarSet")}
                  </Badge>
                ) : null}
              </Field>
            </FieldGroup>
            <div className="flex flex-wrap gap-2">
              <form.SubmitButton className="w-auto" pendingLabel={t("saving")}>
                {t("save")}
              </form.SubmitButton>
              {avatarSet ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={pending}
                  onClick={clearAvatar}
                >
                  {t("clearAvatar")}
                </Button>
              ) : null}
            </div>
          </Form>
        </form.AppForm>
      </CardContent>
    </Card>
  );
}
