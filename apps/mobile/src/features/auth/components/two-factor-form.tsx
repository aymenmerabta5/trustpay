import type * as React from "react";
import { Pressable, View } from "react-native";
import { Link } from "expo-router";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Text } from "@/components/ui/text";
import { cn } from "@/lib/utils";
import { useSurfaceTranslations } from "@/lib/translations";
import { AuthFrame } from "./auth-frame";
import { NativeFormField as AuthTextField } from "@/components/form-fields/native-field";
import type { TwoFactorFormState } from "../types";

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

export function TwoFactorForm({
  state,
  totpUri,
}: {
  state: TwoFactorFormState;
  totpUri: string;
}): React.JSX.Element {
  const t = useSurfaceTranslations("auth");
  const { form } = state;
  const setupMode = Boolean(totpUri);
  return (
    <AuthFrame
      title={t("twoFactor.title")}
      description={t(
        state.useBackupCode ? "twoFactor.backupCodeDescription" : "twoFactor.description",
      )}
      footer={
        <View className="gap-3">
          <View className="flex-row flex-wrap gap-2">
            <Link href="/auth/sign-in" asChild>
              <Button variant="ghost">
                <Text>{t("twoFactor.backSignIn")}</Text>
              </Button>
            </Link>
          </View>
          <Text className="text-center text-xs leading-5 text-muted-foreground">
            {t("twoFactor.securityNote")}
          </Text>
        </View>
      }
    >
      <View className="flex-row flex-wrap items-center gap-2">
        <Badge variant="secondary">{t("twoFactor.badge")}</Badge>
        <Text className="text-xs leading-5 text-muted-foreground">
          {t("twoFactor.securitySummary")}
        </Text>
      </View>
      {state.error ? (
        <Alert variant="destructive" accessibilityRole="alert">
          <AlertTitle>{t("twoFactor.errorTitle")}</AlertTitle>
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      ) : null}
      {totpUri ? (
        <View className="gap-2">
          <Text className="text-sm font-medium">{t("twoFactor.setupUriLabel")}</Text>
          <Input
            accessibilityLabel={t("twoFactor.setupUriLabel")}
            value={totpUri}
            editable={false}
            selectTextOnFocus
          />
        </View>
      ) : null}
      <form.Subscribe selector={(value) => value.isSubmitting}>
        {(pending) => (
          <View className="gap-4">
            <form.Field name="code">
              {(field) =>
                state.useBackupCode ? (
                  <AuthTextField
                    label={t("twoFactor.backupCodeLabel")}
                    description={t("twoFactor.backupCodeDescription")}
                    value={field.state.value}
                    onChange={field.handleChange}
                    onBlur={field.handleBlur}
                    errors={field.state.meta.errors}
                    disabled={pending}
                    autoCapitalize="none"
                  />
                ) : (
                  <View className="gap-2">
                    <Text className="text-sm font-medium">{t("twoFactor.codeLabel")}</Text>
                    <Input
                      accessibilityLabel={t("twoFactor.codeLabel")}
                      accessibilityHint={t("twoFactor.codeDescription")}
                      accessibilityState={{ disabled: pending }}
                      className="text-center text-lg tracking-widest"
                      value={field.state.value}
                      onChangeText={(value) =>
                        field.handleChange(value.replace(/[^0-9]/g, "").slice(0, 6))
                      }
                      onBlur={field.handleBlur}
                      editable={!pending}
                      placeholder={t("twoFactor.codePlaceholder")}
                      keyboardType="number-pad"
                      maxLength={6}
                      autoComplete="one-time-code"
                      textContentType="oneTimeCode"
                    />
                    <Text className="text-xs text-muted-foreground">
                      {t("twoFactor.codeDescription")}
                    </Text>
                    {firstError(field.state.meta.errors) ? (
                      <Text accessibilityRole="alert" className="text-sm text-destructive">
                        {firstError(field.state.meta.errors)}
                      </Text>
                    ) : null}
                  </View>
                )
              }
            </form.Field>
            {setupMode ? null : (
              <form.Field name="trustDevice">
                {(field) => (
                  <Pressable
                    accessibilityRole="checkbox"
                    accessibilityLabel={t("twoFactor.trustDeviceLabel")}
                    accessibilityHint={t("twoFactor.trustDeviceDescription")}
                    accessibilityState={{ checked: field.state.value, disabled: pending }}
                    className="min-h-11 flex-row items-start gap-3 py-1"
                    disabled={pending}
                    onPress={() => field.handleChange(!field.state.value)}
                  >
                    <View
                      className={cn(
                        "mt-0.5 size-5 items-center justify-center rounded border",
                        field.state.value
                          ? "border-primary bg-primary"
                          : "border-input bg-background",
                      )}
                    >
                      {field.state.value ? (
                        <Text className="text-xs font-bold text-primary-foreground">✓</Text>
                      ) : null}
                    </View>
                    <View className="flex-1 gap-0.5">
                      <Text className="text-sm font-medium">{t("twoFactor.trustDeviceLabel")}</Text>
                      <Text className="text-xs text-muted-foreground">
                        {t("twoFactor.trustDeviceDescription")}
                      </Text>
                    </View>
                  </Pressable>
                )}
              </form.Field>
            )}
            <Button disabled={pending} isLoading={pending} onPress={() => void form.handleSubmit()}>
              <Text>{pending ? t("twoFactor.verifying") : t("twoFactor.submit")}</Text>
            </Button>
            {setupMode ? null : (
              <Button variant="ghost" disabled={pending} onPress={state.toggleMethod}>
                <Text>
                  {t(
                    state.useBackupCode
                      ? "twoFactor.useAuthenticatorCode"
                      : "twoFactor.useBackupCode",
                  )}
                </Text>
              </Button>
            )}
          </View>
        )}
      </form.Subscribe>
    </AuthFrame>
  );
}
