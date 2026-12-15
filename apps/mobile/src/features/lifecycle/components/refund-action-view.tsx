"use client";

import type * as React from "react";
import { KeyboardAvoidingView, Platform, ScrollView } from "react-native";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Text } from "@/components/ui/text";
import type { RefundRequestView } from "../models";

/** Pure view for the mobile refund action; workflow lives in use-refund-request.ts. */
export function RefundActionView({
  model,
  label,
  t,
}: {
  model: RefundRequestView;
  label?: string;
  t: (key: string) => string;
}): React.JSX.Element {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("refunds.title")}</CardTitle>
      </CardHeader>
      <CardContent className="gap-3">
        {model.submitted ? (
          <Alert>
            <AlertTitle>{t("status.requested")}</AlertTitle>
            <AlertDescription>{t("refunds.requestedNotice")}</AlertDescription>
          </Alert>
        ) : null}
        {model.displayedError ? (
          <Alert variant="destructive">
            <AlertTitle>{t("errors.generic")}</AlertTitle>
            <AlertDescription>{model.displayedError}</AlertDescription>
          </Alert>
        ) : null}
        <Button
          variant="outline"
          className="self-start"
          accessibilityLabel={label ?? t("refunds.requestAction")}
          onPress={() => model.setOpen(true)}
        >
          {label ?? t("refunds.requestAction")}
        </Button>
        <Dialog open={model.open} onOpenChange={model.setOpen}>
          <DialogContent accessibilityLabel={t("refunds.dialogTitle")}>
            <KeyboardAvoidingView
              behavior={Platform.OS === "ios" ? "padding" : undefined}
              className="gap-4"
            >
              <DialogHeader>
                <DialogTitle>{t("refunds.dialogTitle")}</DialogTitle>
                <DialogDescription>{t("refunds.dialogDescription")}</DialogDescription>
              </DialogHeader>
              <ScrollView
                keyboardShouldPersistTaps="handled"
                className="max-h-[60vh]"
                contentContainerClassName="gap-3"
              >
                <Text className="text-sm font-medium">{t("refunds.amountLabel")}</Text>
                <Input
                  value={model.amount}
                  onChangeText={model.setAmount}
                  placeholder="10.00"
                  accessibilityLabel={t("refunds.amountLabel")}
                  keyboardType="decimal-pad"
                  maxLength={24}
                  textAlign="left"
                />
                <Text className="text-sm font-medium">{t("refunds.reasonLabel")}</Text>
                <Input
                  value={model.reason}
                  onChangeText={model.setReason}
                  accessibilityLabel={t("refunds.reasonLabel")}
                  maxLength={500}
                  multiline
                  textAlignVertical="top"
                  className="h-24 py-2"
                />
              </ScrollView>
              <DialogFooter>
                <Button
                  variant="outline"
                  disabled={model.pending}
                  onPress={() => model.setOpen(false)}
                >
                  {t("refunds.cancel")}
                </Button>
                <Button
                  disabled={model.pending || model.amount.trim().length === 0}
                  isLoading={model.pending}
                  onPress={model.submit}
                >
                  {model.pending ? t("refunds.submitting") : t("refunds.submit")}
                </Button>
              </DialogFooter>
            </KeyboardAvoidingView>
          </DialogContent>
        </Dialog>
      </CardContent>
    </Card>
  );
}
