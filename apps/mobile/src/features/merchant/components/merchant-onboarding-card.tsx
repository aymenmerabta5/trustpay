import type * as React from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { SIMULATED_CURRENCY_OPTIONS } from "../model";
import type { MerchantProfileModel } from "../use-merchant-profile";
import type { MerchantTranslator } from "../use-merchant-translations";
import { MerchantErrorAlert } from "./merchant-error-alert";
import { MerchantField } from "./merchant-field";
import { MerchantOptionPicker } from "./merchant-option-picker";

interface MerchantOnboardingCardProps {
  model: MerchantProfileModel;
  t: MerchantTranslator;
}

export function MerchantOnboardingCard({
  model,
  t,
}: MerchantOnboardingCardProps): React.JSX.Element {
  const form = model.onboardingForm;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("onboarding.title")}</CardTitle>
        <CardDescription>{t("onboarding.description")}</CardDescription>
      </CardHeader>
      <CardContent className="gap-3">
        <MerchantErrorAlert t={t} message={model.formError} />
        <form.Field name="businessName">
          {(field) => (
            <MerchantField
              label={t("onboarding.businessNameLabel")}
              value={field.state.value}
              onChangeText={field.handleChange}
              onBlur={field.handleBlur}
              maxLength={200}
            />
          )}
        </form.Field>
        <form.Field name="slug">
          {(field) => (
            <MerchantField
              label={t("onboarding.slugLabel")}
              placeholder={t("onboarding.slugPlaceholder")}
              value={field.state.value}
              onChangeText={field.handleChange}
              onBlur={field.handleBlur}
              autoCapitalize="none"
              textAlign="left"
              maxLength={64}
            />
          )}
        </form.Field>
        <form.Field name="email">
          {(field) => (
            <MerchantField
              label={t("onboarding.emailLabel")}
              value={field.state.value}
              onChangeText={field.handleChange}
              onBlur={field.handleBlur}
              keyboardType="email-address"
              autoCapitalize="none"
              textAlign="left"
              maxLength={255}
            />
          )}
        </form.Field>
        <form.Field name="currency">
          {(field) => (
            <MerchantOptionPicker
              label={t("onboarding.currencyLabel")}
              options={SIMULATED_CURRENCY_OPTIONS}
              value={field.state.value}
              onChange={field.handleChange}
              disabled={model.pending}
            />
          )}
        </form.Field>
        <Button
          disabled={model.pending}
          isLoading={model.pending}
          onPress={() => void form.handleSubmit()}
        >
          {t("onboarding.submit")}
        </Button>
      </CardContent>
    </Card>
  );
}
