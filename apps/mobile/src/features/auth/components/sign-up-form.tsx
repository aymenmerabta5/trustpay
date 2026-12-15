import type * as React from "react";
import { useRef } from "react";
import { View, type TextInput } from "react-native";
import { Link } from "expo-router";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { useSurfaceTranslations } from "@/lib/translations";
import { AuthDivider, AuthFrame } from "./auth-frame";
import { AuthTextField } from "./auth-text-field";
import { PasswordField } from "./password-field";
import type { SignUpFormState } from "../types";

export function SignUpForm({ state }: { state: SignUpFormState }): React.JSX.Element {
  const t = useSurfaceTranslations("auth");
  const { methods, form } = state;
  const error = state.error ?? methods.error;
  const emailRef = useRef<TextInput>(null);
  const passwordRef = useRef<TextInput>(null);
  return (
    <AuthFrame
      title={t("signUp.title")}
      description={t("signUp.description")}
      footer={
        <View className="flex-row flex-wrap items-center justify-between gap-2">
          <Link href="/" asChild>
            <Button variant="ghost">
              <Text>{t("signUp.backHome")}</Text>
            </Button>
          </Link>
          <View className="flex-row flex-wrap items-center gap-1">
            <Text className="text-sm text-muted-foreground">{t("signUp.signInPrompt")}</Text>
            <Link href="/auth/sign-in" asChild>
              <Button variant="ghost">
                <Text>{t("signUp.signInLink")}</Text>
              </Button>
            </Link>
          </View>
        </View>
      }
    >
      {error ? (
        <Alert accessibilityRole="alert" variant="destructive">
          <AlertTitle>{t("signUp.errorTitle")}</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      <form.Subscribe selector={(value) => value.isSubmitting}>
        {(pending) => (
          <View className="gap-4">
            <View className="gap-2">
              <Button
                variant="outline"
                disabled={pending || methods.pending}
                onPress={() => void methods.onOAuth("google")}
              >
                <Text>{t("signUp.oauthGoogle")}</Text>
              </Button>
              <Button
                variant="outline"
                disabled={pending || methods.pending}
                onPress={() => void methods.onOAuth("github")}
              >
                <Text>{t("signUp.oauthGitHub")}</Text>
              </Button>
            </View>
            <AuthDivider label={t("signUp.or")} />
            <form.Field name="name">
              {(input) => (
                <AuthTextField
                  label={t("signUp.nameLabel")}
                  placeholder={t("signUp.namePlaceholder")}
                  value={input.state.value}
                  onChange={input.handleChange}
                  onBlur={input.handleBlur}
                  errors={input.state.meta.errors}
                  disabled={pending || methods.pending}
                  autoCapitalize="words"
                  autoComplete="name"
                  textContentType="name"
                  returnKeyType="next"
                  maxLength={50}
                  onSubmitEditing={() => emailRef.current?.focus()}
                />
              )}
            </form.Field>
            <form.Field name="email">
              {(input) => (
                <AuthTextField
                  label={t("signUp.emailLabel")}
                  placeholder={t("signUp.emailPlaceholder")}
                  value={input.state.value}
                  onChange={input.handleChange}
                  onBlur={input.handleBlur}
                  errors={input.state.meta.errors}
                  disabled={pending || methods.pending}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoComplete="email"
                  textContentType="emailAddress"
                  returnKeyType="next"
                  inputRef={emailRef}
                  onSubmitEditing={() => passwordRef.current?.focus()}
                />
              )}
            </form.Field>
            <form.Field name="password">
              {(input) => (
                <PasswordField
                  label={t("signUp.passwordLabel")}
                  description={t("signUp.passwordDescription")}
                  value={input.state.value}
                  onChange={input.handleChange}
                  onBlur={input.handleBlur}
                  errors={input.state.meta.errors}
                  disabled={pending || methods.pending}
                  autoComplete="new-password"
                  textContentType="newPassword"
                  returnKeyType="done"
                  inputRef={passwordRef}
                  onSubmitEditing={() => {
                    if (!pending && !methods.pending) void form.handleSubmit();
                  }}
                />
              )}
            </form.Field>
            <Button
              disabled={pending || methods.pending}
              isLoading={pending}
              onPress={() => void form.handleSubmit()}
            >
              <Text>{pending ? t("signUp.submitting") : t("signUp.submit")}</Text>
            </Button>
            <Text className="text-xs text-muted-foreground">{t("signUp.termsPrefix")}</Text>
          </View>
        )}
      </form.Subscribe>
    </AuthFrame>
  );
}
