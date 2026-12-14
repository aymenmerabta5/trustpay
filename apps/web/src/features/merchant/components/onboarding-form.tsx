"use client";
import type * as React from "react";
import { useTranslations } from "next-intl";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FieldGroup } from "@/components/ui/field";
import { Form } from "@/components/ui/form";
import { SIMULATED_CURRENCIES } from "../model";
import type { MerchantProfileModel } from "../use-merchant-profile";

type OnboardingFormModel = MerchantProfileModel["onboardingForm"];

interface OnboardingFormProps {
  form: OnboardingFormModel;
  pending: boolean;
  error: string | null;
}

export function OnboardingForm({ form, pending, error }: OnboardingFormProps): React.JSX.Element {
  const t = useTranslations("merchant");
  const currencyOptions = SIMULATED_CURRENCIES.map((currency) => ({
    label: currency,
    value: currency,
  }));

  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">{t("onboarding.title")}</CardTitle>
        <CardDescription>{t("onboarding.description")}</CardDescription>
      </CardHeader>
      <CardContent>
        {error ? (
          <Alert variant="destructive" className="mb-4">
            <AlertTitle>{t("dialogs.errorTitle")}</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
        <form.AppForm>
          <Form form={form} className="flex flex-col gap-4">
            <FieldGroup>
              <form.AppField name="businessName">
                {(field) => (
                  <field.TextField
                    label={t("onboarding.businessNameLabel")}
                    required
                    maxLength={200}
                  />
                )}
              </form.AppField>
              <form.AppField name="slug">
                {(field) => (
                  <field.TextField
                    label={t("onboarding.slugLabel")}
                    placeholder={t("onboarding.slugPlaceholder")}
                    required
                    maxLength={64}
                    dir="ltr"
                  />
                )}
              </form.AppField>
              <form.AppField name="email">
                {(field) => (
                  <field.TextField
                    label={t("onboarding.emailLabel")}
                    required
                    maxLength={255}
                    dir="ltr"
                  />
                )}
              </form.AppField>
              <form.AppField name="currency">
                {(field) => (
                  <field.SelectField
                    label={t("onboarding.currencyLabel")}
                    options={currencyOptions}
                  />
                )}
              </form.AppField>
            </FieldGroup>
            <div>
              <form.SubmitButton pendingLabel={t("onboarding.submit")} disabled={pending}>
                {t("onboarding.submit")}
              </form.SubmitButton>
            </div>
          </Form>
        </form.AppForm>
      </CardContent>
    </Card>
  );
}
