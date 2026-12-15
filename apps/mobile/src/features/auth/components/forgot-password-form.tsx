import type * as React from "react";
import { View } from "react-native";
import { Link } from "expo-router";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { useSurfaceTranslations } from "@/lib/translations";
import { AuthFrame } from "./auth-frame";
import { AuthTextField } from "./auth-text-field";
import type { ForgotPasswordFormState } from "../types";

export function ForgotPasswordForm({
  state,
}: {
  state: ForgotPasswordFormState;
}): React.JSX.Element {
  const t = useSurfaceTranslations("recovery");
  const { form } = state;
  return (
    <AuthFrame
      title={t("forgotPassword.title")}
      description={t("forgotPassword.description")}
      footer={
        <View className="flex-row flex-wrap items-center justify-between gap-2">
          <Link href="/" asChild>
            <Button variant="ghost">
              <Text>{t("forgotPassword.backHome")}</Text>
            </Button>
          </Link>
          <View className="flex-row flex-wrap items-center gap-1">
            <Link href="/auth/sign-in" asChild>
              <Button variant="ghost">
                <Text>{t("forgotPassword.backSignIn")}</Text>
              </Button>
            </Link>
            <Link href="/auth/sign-up" asChild>
              <Button variant="ghost">
                <Text>{t("forgotPassword.createAccount")}</Text>
              </Button>
            </Link>
          </View>
        </View>
      }
    >
      {state.error ? (
        <Alert variant="destructive" accessibilityRole="alert">
          <AlertTitle>{t("forgotPassword.errorTitle")}</AlertTitle>
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      ) : null}
      {state.success ? (
        <Alert accessibilityRole="alert">
          <AlertTitle>{t("forgotPassword.successTitle")}</AlertTitle>
          <AlertDescription>{t("forgotPassword.successMessage")}</AlertDescription>
        </Alert>
      ) : null}
      <form.Subscribe selector={(value) => value.isSubmitting}>
        {(pending) => (
          <View className="gap-4">
            <form.Field name="email">
              {(field) => (
                <AuthTextField
                  label={t("forgotPassword.emailLabel")}
                  description={t("forgotPassword.emailDescription")}
                  placeholder={t("forgotPassword.emailPlaceholder")}
                  value={field.state.value}
                  onChange={field.handleChange}
                  onBlur={field.handleBlur}
                  errors={field.state.meta.errors}
                  disabled={pending}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoComplete="email"
                  textContentType="emailAddress"
                  returnKeyType="send"
                  onSubmitEditing={() => {
                    if (!pending) void form.handleSubmit();
                  }}
                />
              )}
            </form.Field>
            <Button disabled={pending} isLoading={pending} onPress={() => void form.handleSubmit()}>
              <Text>{pending ? t("forgotPassword.submitting") : t("forgotPassword.submit")}</Text>
            </Button>
          </View>
        )}
      </form.Subscribe>
    </AuthFrame>
  );
}
