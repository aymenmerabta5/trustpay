"use client";
import type * as React from "react";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Text } from "@/components/ui/text";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import type { useJobWorkspace } from "../use-job-workspace";
import { useTranslations } from "@/lib/i18n";

export function JobWorkspace({
  message,
  setMessage,
  runId,
  setRunId,
  result,
  error,
  isPending,
  enqueue,
  refresh,
  cancel,
}: ReturnType<typeof useJobWorkspace>): React.JSX.Element {
  const t = useTranslations("jobs");
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      className="flex-1 bg-background"
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      automaticallyAdjustKeyboardInsets
      contentContainerStyle={{ paddingBottom: insets.bottom }}
    >
      <View className="w-full max-w-[760px] self-center gap-5 p-5">
        <View className="gap-1">
          <Text accessibilityRole="header" className="text-2xl font-bold tracking-tight">
            {t("title")}
          </Text>
          <Text className="text-sm text-muted-foreground">{t("description")}</Text>
        </View>
        {isPending ? (
          <Text accessibilityLiveRegion="polite" className="text-sm text-muted-foreground">
            {t("pending")}
          </Text>
        ) : null}
        <Card>
          <CardHeader>
            <CardTitle>{t("runTitle")}</CardTitle>
          </CardHeader>
          <CardContent className="gap-3">
            <Text className="text-sm font-medium">{t("echoPayload")}</Text>
            <Input
              editable={!isPending}
              value={message}
              onChangeText={setMessage}
              accessibilityLabel={t("echoPayload")}
              returnKeyType="go"
              onSubmitEditing={enqueue}
            />
            <Button
              className="self-start"
              disabled={isPending}
              isLoading={isPending}
              onPress={enqueue}
            >
              {t("enqueue")}
            </Button>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{t("statusTitle")}</CardTitle>
          </CardHeader>
          <CardContent className="gap-3">
            <Text className="text-sm font-medium">{t("runId")}</Text>
            <Input
              editable={!isPending}
              value={runId}
              onChangeText={setRunId}
              accessibilityLabel={t("runId")}
              autoCapitalize="none"
              autoComplete="off"
              returnKeyType="search"
              onSubmitEditing={refresh}
            />
            <View className="flex-row flex-wrap gap-2">
              <Button disabled={isPending} variant="outline" onPress={refresh}>
                {t("refresh")}
              </Button>
              <Button disabled={isPending} variant="destructive" onPress={cancel}>
                {t("cancel")}
              </Button>
            </View>
          </CardContent>
        </Card>
        {error ? (
          <Alert
            accessibilityLiveRegion="assertive"
            accessibilityRole="alert"
            variant="destructive"
          >
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
        {result !== null ? (
          <Card>
            <CardHeader>
              <CardTitle>{t("result")}</CardTitle>
            </CardHeader>
            <CardContent>
              <ScrollView horizontal showsHorizontalScrollIndicator>
                <Text selectable className="rounded-lg bg-muted p-3 font-mono text-xs">
                  {JSON.stringify(result, null, 2)}
                </Text>
              </ScrollView>
            </CardContent>
          </Card>
        ) : null}
      </View>
    </ScrollView>
  );
}
