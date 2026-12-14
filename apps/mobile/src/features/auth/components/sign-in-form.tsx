import type * as React from "react";
import { View } from "react-native";
import { Link } from "expo-router";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { useSurfaceTranslations } from "@/lib/translations";
import { AuthDivider, AuthFrame } from "./auth-frame";
import { NativeFormField as AuthTextField } from "@/components/form-fields/native-field";
import type { SignInFormState } from "../types";

export function SignInForm({ state }: { state: SignInFormState }): React.JSX.Element {
  const t = useSurfaceTranslations("auth");
  const { methods, form, notice } = state;
  const error = state.error ?? methods.error;
  return (
    <AuthFrame
      title={t("signIn.title")}
      description={t("signIn.description")}
      footer={
        <View className="gap-1">
          <View className="flex-row flex-wrap justify-between gap-2">
            <Link href="/" asChild>
              <Button variant="ghost">
                <Text>{t("signIn.backHome")}</Text>
              </Button>
            </Link>
            <Link href="/auth/sign-up" asChild>
              <Button variant="ghost">
                <Text>{t("signIn.createAccountLink")}</Text>
              </Button>
            </Link>
          </View>
          <View className="flex-row flex-wrap justify-center gap-1">
            <Link href="/auth/magic-link" asChild>
              <Button variant="ghost" size="sm">
                <Text>{t("signIn.magicLink")}</Text>
              </Button>
            </Link>
            <Link href="/auth/verify-email" asChild>
              <Button variant="ghost" size="sm">
                <Text>{t("signIn.verifyEmail")}</Text>
              </Button>
            </Link>
          </View>
        </View>
      }
    >
      {notice ? (
        <Alert accessibilityRole="alert">
          <AlertDescription>{notice}</AlertDescription>
        </Alert>
      ) : null}
      {error ? (
        <Alert accessibilityRole="alert" variant="destructive">
          <AlertTitle>{t("signIn.errorTitle")}</AlertTitle>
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
                <Text>{t("signIn.oauthGoogle")}</Text>
              </Button>
              <Button
                variant="outline"
                disabled={pending || methods.pending}
                onPress={() => void methods.onOAuth("github")}
              >
                <Text>{t("signIn.oauthGitHub")}</Text>
              </Button>
            </View>
            <AuthDivider label={t("signIn.or")} />
            <form.Field name="email">
              {(input) => (
                <AuthTextField
                  label={t("signIn.emailLabel")}
                  placeholder={t("signIn.emailPlaceholder")}
                  value={input.state.value}
                  onChange={input.handleChange}
                  onBlur={input.handleBlur}
                  errors={input.state.meta.errors}
                  disabled={pending || methods.pending}
                  keyboardType="email-address"
                  autoCapitalize="none"
                />
              )}
            </form.Field>
            <form.Field name="password">
              {(input) => (
                <AuthTextField
                  label={t("signIn.passwordLabel")}
                  value={input.state.value}
                  onChange={input.handleChange}
                  onBlur={input.handleBlur}
                  errors={input.state.meta.errors}
                  disabled={pending || methods.pending}
                  secureTextEntry
                  maxLength={64}
                />
              )}
            </form.Field>
            <Link href="/auth/forgot-password" asChild>
              <Button variant="ghost" className="self-end" size="sm">
                <Text className="text-primary">{t("signIn.forgotPassword")}</Text>
              </Button>
            </Link>
            <Button
              disabled={pending || methods.pending}
              isLoading={pending}
              onPress={() => void form.handleSubmit()}
            >
              <Text>{pending ? t("signIn.submitting") : t("signIn.submit")}</Text>
            </Button>
            <Text className="text-xs text-muted-foreground">{t("signIn.securityNote")}</Text>
          </View>
        )}
      </form.Subscribe>
    </AuthFrame>
  );
}
