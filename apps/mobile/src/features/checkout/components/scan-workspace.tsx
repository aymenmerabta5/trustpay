"use client";

import type * as React from "react";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Text } from "@/components/ui/text";
import type { QrScanWorkspace } from "../use-qr-scan";

/**
 * QR scan fallback screen. TODO: replace manual entry + paste with a live
 * `expo-camera` scanner once that dependency is added by the integrator
 * (it is absent from `apps/mobile` today; see `use-qr-scan.ts`).
 */
export function ScanWorkspace(ws: QrScanWorkspace): React.JSX.Element {
  const { t } = ws;
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerStyle={{ paddingBottom: insets.bottom + 16 }}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
    >
      <View className="gap-4 p-5">
        <Button variant="ghost" size="sm" className="self-start" onPress={ws.goBack}>
          {t("scan.back")}
        </Button>

        <Text className="text-2xl font-bold" accessibilityRole="header">
          {t("scan.title")}
        </Text>
        <Text className="text-sm text-muted-foreground">{t("scan.description")}</Text>

        <Alert>
          <AlertTitle>{t("scan.cameraTodoTitle")}</AlertTitle>
          <AlertDescription>{t("scan.cameraTodoDescription")}</AlertDescription>
        </Alert>

        {ws.signedOut ? (
          <Alert>
            <AlertTitle>{t("scan.signInTitle")}</AlertTitle>
            <AlertDescription>{t("scan.signInDescription")}</AlertDescription>
            <Button variant="outline" size="sm" className="mt-2 self-start" onPress={ws.signIn}>
              {t("scan.signIn")}
            </Button>
          </Alert>
        ) : null}

        {ws.invalid ? (
          <Alert variant="destructive">
            <AlertDescription accessibilityRole="alert">{t("scan.invalid")}</AlertDescription>
          </Alert>
        ) : null}

        {ws.pasteEmpty ? (
          <Alert>
            <AlertDescription accessibilityRole="alert">
              {t("scan.clipboardEmpty")}
            </AlertDescription>
          </Alert>
        ) : null}

        {ws.pasteFailed ? (
          <Alert variant="destructive">
            <AlertDescription accessibilityRole="alert">{t("scan.pasteFailed")}</AlertDescription>
          </Alert>
        ) : null}

        <Card>
          <CardHeader>
            <CardTitle>{t("scan.manualTitle")}</CardTitle>
            <CardDescription>{t("scan.manualDescription")}</CardDescription>
          </CardHeader>
          <CardContent className="gap-3">
            <Input
              value={ws.linkText}
              onChangeText={ws.setLinkText}
              placeholder={t("scan.placeholder")}
              autoCapitalize="none"
              autoCorrect={false}
              autoFocus
              clearButtonMode="while-editing"
              returnKeyType="go"
              onSubmitEditing={ws.submit}
              accessibilityLabel={t("scan.manualTitle")}
            />
            <Button disabled={!ws.canSubmit || ws.pasting} onPress={ws.submit}>
              {t("scan.open")}
            </Button>
            <Button
              variant="outline"
              disabled={ws.pasting}
              isLoading={ws.pasting}
              onPress={ws.paste}
            >
              {t("scan.paste")}
            </Button>
          </CardContent>
        </Card>
      </View>
    </ScrollView>
  );
}
