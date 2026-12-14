"use client";
import type * as React from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  RefreshControl,
  ScrollView,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { useTranslations } from "@/lib/i18n";
import { SignInRequired } from "./sign-in-required";
import { StatementDetailCard } from "./statement-detail-card";
import { StatementExportCard } from "./statement-export-card";
import { StatementListCard } from "./statement-list-card";
import type { StatementsWorkspaceModel } from "../use-statements-workspace";

export function StatementsWorkspace(model: StatementsWorkspaceModel): React.JSX.Element {
  const { t } = model;
  const common = useTranslations("common");
  const router = useRouter();
  const goBack = () => (router.canGoBack() ? router.back() : router.replace("/settings"));

  if (model.session.pending) {
    return (
      <View className="flex-1 items-center justify-center bg-background">
        <ActivityIndicator accessibilityLabel={common("loading")} />
      </View>
    );
  }
  if (!model.session.signedIn) {
    return <SignInRequired title={t("signInRequired")} action={t("signIn")} />;
  }

  return (
    <KeyboardAvoidingView
      className="flex-1"
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        className="flex-1 bg-background"
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={model.refreshing} onRefresh={model.refresh} />}
      >
        <View className="w-full max-w-[760px] gap-4 self-center p-5">
          <Button
            variant="ghost"
            size="sm"
            className="self-start"
            onPress={goBack}
            accessibilityLabel={common("back")}
          >
            <Text>← {common("back")}</Text>
          </Button>
          <Text accessibilityRole="header" className="text-2xl font-bold">
            {t("statements.title")}
          </Text>
          <Text className="text-sm text-muted-foreground">{t("statements.description")}</Text>

          {model.flow.error || model.list.error ? (
            <Alert accessibilityRole="alert" variant="destructive">
              <AlertTitle>{t("errorTitle")}</AlertTitle>
              <AlertDescription>{model.flow.error ?? model.list.error}</AlertDescription>
            </Alert>
          ) : null}
          {model.flow.validationError ? (
            <Alert accessibilityRole="alert" variant="destructive">
              <AlertDescription>{model.flow.validationError}</AlertDescription>
            </Alert>
          ) : null}
          {model.flow.notice ? (
            <Alert>
              <AlertTitle>{t("statements.exportTitle")}</AlertTitle>
              <AlertDescription>{model.flow.notice}</AlertDescription>
            </Alert>
          ) : null}

          <StatementExportCard model={model} />
          <StatementListCard model={model} />
          <StatementDetailCard model={model} />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
