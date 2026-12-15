"use client";

import type * as React from "react";
import {
  KeyboardAvoidingView,
  Platform,
  RefreshControl,
  ScrollView,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import type { useRequestMoney } from "../use-request-money";
import { RequestForm } from "./request-form";
import { RequestList } from "./request-list";
import { RiskChallengeDialog } from "./risk-challenge-dialog";
import { TransfersSignInCard } from "./transfers-sign-in-card";

export function RequestWorkspace({
  form,
  created,
  lists,
  flow,
  actions,
  auth,
  t,
}: ReturnType<typeof useRequestMoney> & { t: (key: string) => string }): React.JSX.Element {
  const insets = useSafeAreaInsets();
  if (auth.signedOut) return <TransfersSignInCard t={t} />;
  return (
    <KeyboardAvoidingView
      className="flex-1"
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        className="flex-1 bg-background"
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingBottom: insets.bottom }}
        refreshControl={<RefreshControl refreshing={lists.refreshing} onRefresh={lists.refresh} />}
      >
        <View className="gap-4 p-5">
          <Text accessibilityRole="header" className="text-2xl font-bold">
            {t("request.title")}
          </Text>
          <Text className="text-sm text-muted-foreground">{t("request.description")}</Text>

          {flow.displayedError ? (
            <Alert variant="destructive" accessibilityRole="alert">
              <AlertTitle>{t("errors.generic")}</AlertTitle>
              <AlertDescription>{flow.displayedError}</AlertDescription>
            </Alert>
          ) : null}
          {lists.error ? (
            <Alert variant="destructive" accessibilityRole="alert">
              <AlertDescription>{lists.error}</AlertDescription>
              <Button size="sm" variant="outline" className="mt-3" onPress={lists.refresh}>
                {t("request.retry")}
              </Button>
            </Alert>
          ) : null}

          <RequestForm form={form} created={created} flow={flow} actions={actions} t={t} />

          <RequestList lists={lists} flow={flow} actions={actions} t={t} />
        </View>
      </ScrollView>
      <RiskChallengeDialog
        open={flow.challengeOpen}
        pending={flow.pending}
        t={t}
        onContinue={actions.completeChallenge}
        onCancel={actions.cancelChallenge}
      />
    </KeyboardAvoidingView>
  );
}
