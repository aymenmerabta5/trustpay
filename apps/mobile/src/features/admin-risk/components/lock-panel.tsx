import type * as React from "react";
import { View } from "react-native";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Text } from "@/components/ui/text";
import { FormField } from "@/features/admin-users/components/admin-ui";
import type { AccountLockModel } from "../use-account-lock";

export function LockPanel({ model }: { model: AccountLockModel }): React.JSX.Element {
  const { t } = model;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("fraud.lockTitle")}</CardTitle>
        <CardDescription>{t("fraud.lockDescription")}</CardDescription>
      </CardHeader>
      <CardContent className="gap-4">
        {model.errorText ? (
          <Alert accessibilityRole="alert" variant="destructive">
            <AlertTitle>{t("fraud.lockErrorTitle")}</AlertTitle>
            <AlertDescription>{model.errorText}</AlertDescription>
          </Alert>
        ) : null}
        {model.lastLocked !== null ? (
          <Text accessibilityLiveRegion="polite" className="text-sm text-muted-foreground">
            {model.lastLocked ? t("fraud.lockedNotice") : t("fraud.unlockedNotice")}
          </Text>
        ) : null}
        <FormField label={t("fraud.userIdLabel")} error={model.userIdError}>
          <Input
            value={model.userId}
            onChangeText={model.setUserId}
            autoCapitalize="none"
            autoComplete="off"
            maxLength={128}
            editable={!model.pending}
          />
        </FormField>
        <FormField label={t("fraud.reasonLabel")}>
          <Input
            value={model.reason}
            onChangeText={model.setReason}
            maxLength={500}
            editable={!model.pending}
          />
        </FormField>
        <View className="flex-row flex-wrap gap-2">
          <Button variant="destructive" disabled={model.pending} onPress={() => void model.lock()}>
            {t("fraud.lock")}
          </Button>
          <Button variant="outline" disabled={model.pending} onPress={() => void model.unlock()}>
            {t("fraud.unlock")}
          </Button>
        </View>
      </CardContent>
    </Card>
  );
}
