import type * as React from "react";
import { View } from "react-native";
import { Link } from "expo-router";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { useSurfaceTranslations } from "@/lib/translations";
import { AuthFrame } from "./auth-frame";
import type { EmailFlowFormState } from "../types";

export function VerifyEmailNotice({
  state,
  email,
}: {
  state: EmailFlowFormState;
  email?: string;
}): React.JSX.Element {
  const t = useSurfaceTranslations("auth");
  const { form } = state;
  return (
    <AuthFrame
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
      {email ? (
        <Text className="text-sm text-muted-foreground">
          {t("emailFlow.emailLabel")}: <Text className="font-medium text-foreground">{email}</Text>
        </Text>
      ) : null}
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
      {email ? (
        <form.Subscribe selector={(value) => value.isSubmitting}>
          {(pending) => (
            <View className="gap-4">
              <Button
                disabled={pending}
                isLoading={pending}
                onPress={() => void form.handleSubmit()}
              >
                <Text>{pending ? t("emailFlow.sending") : t("emailFlow.sendLink")}</Text>
              </Button>
            </View>
          )}
        </form.Subscribe>
      ) : null}
    </AuthFrame>
  );
}
