import * as React from "react";
import { Pressable, View } from "react-native";
import { Link } from "expo-router";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Text } from "@/components/ui/text";
import { useSurfaceTranslations } from "@/lib/translations";
import { AuthFrame } from "./auth-frame";
import type { ResetPasswordFormState } from "../types";

function firstError(errors: readonly unknown[]): string | null {
  for (const error of errors) {
    if (typeof error === "string" && error) return error;
    if (
      error &&
      typeof error === "object" &&
      "message" in error &&
      typeof error.message === "string"
    )
      return error.message;
  }
  return null;
}

function PasswordField({
  label,
  description,
  value,
  onChange,
  onBlur,
  errors,
  disabled,
  returnKeyType,
  onSubmitEditing,
}: {
  label: string;
  description: string;
  value: string;
  onChange(value: string): void;
  onBlur(): void;
  errors: readonly unknown[];
  disabled: boolean;
  returnKeyType?: "next" | "done";
  onSubmitEditing?: () => void;
}): React.JSX.Element {
  const t = useSurfaceTranslations("common");
  const [visible, setVisible] = React.useState(false);
  const error = firstError(errors);
  return (
    <View className="gap-2">
      <View className="flex-row items-center justify-between gap-2">
        <Text className="text-sm font-medium">{label}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t(visible ? "hidePassword" : "showPassword")}
          accessibilityState={{ disabled }}
          className="min-h-11 justify-center px-1"
          disabled={disabled}
          onPress={() => setVisible((current) => !current)}
        >
          <Text className="text-xs font-medium text-muted-foreground">
            {t(visible ? "hidePassword" : "showPassword")}
          </Text>
        </Pressable>
      </View>
      <Input
        accessibilityLabel={label}
        value={value}
        onChangeText={onChange}
        onBlur={onBlur}
        secureTextEntry={!visible}
        editable={!disabled}
        maxLength={64}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType={returnKeyType}
        onSubmitEditing={onSubmitEditing}
      />
      <Text className="text-xs text-muted-foreground">{description}</Text>
      {error ? (
        <Text accessibilityRole="alert" className="text-sm text-destructive">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

export function ResetPasswordForm({ state }: { state: ResetPasswordFormState }): React.JSX.Element {
  const t = useSurfaceTranslations("recovery");
  const { form } = state;
  const linkInvalid = !state.token;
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
                    returnKeyType="done"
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
