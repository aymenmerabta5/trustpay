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
import type { useSendTransfer } from "../use-send-transfer";
import { RiskChallengeDialog } from "./risk-challenge-dialog";
import { SendForm } from "./send-form";
import { TransfersSignInCard } from "./transfers-sign-in-card";
import { TransferHistoryList } from "./transfer-history-list";
import { TransferReceipt } from "./transfer-receipt";

export function SendWorkspace({
  form,
  flow,
  history,
  auth,
  t,
}: ReturnType<typeof useSendTransfer> & { t: (key: string) => string }): React.JSX.Element {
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
        refreshControl={
          <RefreshControl refreshing={history.refreshing} onRefresh={history.refresh} />
        }
      >
        <View className="gap-4 p-5">
          <Text accessibilityRole="header" className="text-2xl font-bold">
            {t("send.title")}
          </Text>
          <Text className="text-sm text-muted-foreground">{t("send.description")}</Text>

          {flow.displayedError ? (
            <Alert variant="destructive" accessibilityRole="alert">
              <AlertTitle>{t("errors.title")}</AlertTitle>
              <AlertDescription>{flow.displayedError}</AlertDescription>
            </Alert>
          ) : null}

          {flow.step === "done" && flow.result ? (
            <TransferReceipt
              transfer={flow.result}
              t={t}
              onSendAnother={flow.sendAnother}
              onReportProblem={flow.reportProblem}
            />
          ) : (
            <SendForm form={form} flow={flow} t={t} />
          )}

          <TransferHistoryList history={history} pending={flow.pending} t={t} />
        </View>
      </ScrollView>
      <RiskChallengeDialog
        open={flow.challengeOpen}
        pending={flow.pending}
        t={t}
        onContinue={flow.completeChallenge}
        onCancel={flow.cancelChallenge}
      />
    </KeyboardAvoidingView>
  );
}
