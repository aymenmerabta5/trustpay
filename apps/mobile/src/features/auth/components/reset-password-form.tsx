import type * as React from "react";
import { useRef } from "react";
import { View, type TextInput } from "react-native";
import { Link } from "expo-router";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { useSurfaceTranslations } from "@/lib/translations";
import { AuthFrame } from "./auth-frame";
import { PasswordField } from "./password-field";
import type { ResetPasswordFormState } from "../types";

export function ResetPasswordForm({ state }: { state: ResetPasswordFormState }): React.JSX.Element {
  const t = useSurfaceTranslations("recovery");
  const { form } = state;
  const linkInvalid = !state.token;
  const confirmRef = useRef<TextInput>(null);
  return (
    <AuthFrame
      title={t("resetPassword.title")}
      description={t("resetPassword.description")}
      footer={
        <Link href="/auth/sign-in" asChild>
          <Button variant="ghost">
            <Text>{t("resetPassword.backSignIn")}</Text>
          </Button>
        </Link>
      }
    >
      {state.error ? (
        <Alert variant={linkInvalid ? "default" : "destructive"} accessibilityRole="alert">
          <AlertTitle>
            {t(linkInvalid ? "resetPassword.invalidLinkTitle" : "resetPassword.errorTitle")}
          </AlertTitle>
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      ) : null}
      {linkInvalid ? (
        <View className="gap-3">
          <Text className="text-sm text-muted-foreground">
            {t("resetPassword.invalidLinkDescription")}
          </Text>
          <Link href="/auth/forgot-password" asChild>
            <Button variant="outline">
              <Text>{t("resetPassword.requestNewLink")}</Text>
            </Button>
          </Link>
        </View>
      ) : (
        <form.Subscribe selector={(value) => value.isSubmitting}>
          {(pending) => (
            <View className="gap-4">
              <form.Field name="newPassword">
                {(field) => (
                  <PasswordField
                    label={t("resetPassword.newPasswordLabel")}
                    description={t("resetPassword.newPasswordDescription")}
                    value={field.state.value}
                    onChange={field.handleChange}
                    onBlur={field.handleBlur}
                    errors={field.state.meta.errors}
                    disabled={pending}
                    autoComplete="new-password"
                    textContentType="newPassword"
                    returnKeyType="next"
                    onSubmitEditing={() => confirmRef.current?.focus()}
                  />
                )}
              </form.Field>
              <form.Field name="confirmPassword">
                {(field) => (
                  <PasswordField
                    label={t("resetPassword.confirmPasswordLabel")}
                    description={t("resetPassword.confirmPasswordDescription")}
                    value={field.state.value}
                    onChange={field.handleChange}
                    onBlur={field.handleBlur}
                    errors={field.state.meta.errors}
                    disabled={pending}
                    autoComplete="new-password"
                    textContentType="newPassword"
                    returnKeyType="done"
                    inputRef={confirmRef}
                    onSubmitEditing={() => {
                      if (!pending) void form.handleSubmit();
                    }}
                  />
                )}
              </form.Field>
              <Button
                disabled={pending}
                isLoading={pending}
                onPress={() => void form.handleSubmit()}
              >
                <Text>{pending ? t("resetPassword.submitting") : t("resetPassword.submit")}</Text>
              </Button>
            </View>
          )}
        </form.Subscribe>
      )}
    </AuthFrame>
  );
}
