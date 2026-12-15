import type * as React from "react";
import { View } from "react-native";
import { Link } from "expo-router";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { useSurfaceTranslations } from "@/lib/translations";
import { AuthFrame } from "./auth-frame";
import { AuthTextField } from "./auth-text-field";
import type { EmailFlowFormState } from "../types";

export function EmailFlowForm({ state }: { state: EmailFlowFormState }): React.JSX.Element {
  const t = useSurfaceTranslations("auth");
  const { form } = state;
  return (
    <AuthFrame
      kicker={t("emailFlow.kicker")}
      title={t("emailFlow.verifyEmail.title")}
      description={t("emailFlow.verifyEmail.description")}
      footer={
        <Link href="/auth/sign-in" asChild>
          <Button variant="ghost">
            <Text>{t("emailFlow.backSignIn")}</Text>
          </Button>
        </Link>
      }
    >
      {state.error ? (
        <Alert variant="destructive" accessibilityRole="alert">
          <AlertTitle>{t("emailFlow.requestErrorTitle")}</AlertTitle>
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      ) : null}
      {state.sent ? (
        <Alert accessibilityRole="alert">
          <AlertTitle>{t("emailFlow.requestedTitle")}</AlertTitle>
          <AlertDescription>{t("emailFlow.verifyEmailSuccess")}</AlertDescription>
        </Alert>
      ) : null}
      <form.Subscribe selector={(value) => value.isSubmitting}>
        {(pending) => (
          <View className="gap-4">
            <form.Field name="email">
              {(field) => (
                <AuthTextField
                  label={t("emailFlow.emailLabel")}
                  placeholder={t("emailFlow.emailPlaceholder")}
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
              <Text>{pending ? t("emailFlow.sending") : t("emailFlow.sendLink")}</Text>
            </Button>
          </View>
        )}
      </form.Subscribe>
    </AuthFrame>
  );
}
