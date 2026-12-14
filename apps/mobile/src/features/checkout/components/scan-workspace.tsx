"use client";

import type * as React from "react";
import { ScrollView, Text, View } from "react-native";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import type { useQrScan } from "../use-qr-scan";

/**
 * QR scan fallback screen. TODO: replace manual entry + paste with a live
 * `expo-camera` scanner once that dependency is added by the integrator
 * (it is absent from `apps/mobile` today; see `use-qr-scan.ts`).
 */
export function ScanWorkspace(ws: ReturnType<typeof useQrScan>): React.JSX.Element {
  const { t } = ws;
  return (
    <ScrollView className="flex-1 bg-background">
      <View className="gap-4 p-5">
        <Text className="text-2xl font-bold">{t("scan.title")}</Text>
        <Text className="text-sm text-muted-foreground">{t("scan.description")}</Text>

        <Alert>
          <AlertTitle>{t("scan.cameraTodoTitle")}</AlertTitle>
          <AlertDescription>{t("scan.cameraTodoDescription")}</AlertDescription>
        </Alert>

        {ws.invalid ? (
          <Alert variant="destructive">
            <AlertDescription>{t("scan.invalid")}</AlertDescription>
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
            />
            <Button disabled={ws.pasting} onPress={ws.submit}>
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
