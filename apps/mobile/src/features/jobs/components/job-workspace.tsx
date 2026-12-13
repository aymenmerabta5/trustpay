"use client";
import type * as React from "react";
import { ScrollView, View } from "react-native";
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
  return (
    <ScrollView className="flex-1 bg-background">
      <View className="w-full max-w-[760px] self-center gap-5 p-5">
        <View className="gap-1">
          <Text className="text-2xl font-bold tracking-tight">{t("title")}</Text>
          <Text className="text-sm text-muted-foreground">{t("description")}</Text>
        </View>
        {isPending ? <Text accessibilityRole="alert">{t("pending")}</Text> : null}
        <Card>
          <CardHeader>
            <CardTitle>{t("runTitle")}</CardTitle>
          </CardHeader>
          <CardContent className="gap-3">
            <Text>{t("echoPayload")}</Text>
            <Input
              editable={!isPending}
              value={message}
              onChangeText={setMessage}
              accessibilityLabel={t("echoPayload")}
            />
            <Button disabled={isPending} onPress={enqueue}>
              <Text>{t("enqueue")}</Text>
            </Button>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{t("statusTitle")}</CardTitle>
          </CardHeader>
          <CardContent className="gap-3">
            <Text>{t("runId")}</Text>
            <Input
              editable={!isPending}
              value={runId}
              onChangeText={setRunId}
              accessibilityLabel={t("runId")}
            />
            <View className="flex-row flex-wrap gap-2">
              <Button disabled={isPending} variant="outline" onPress={refresh}>
                <Text>{t("refresh")}</Text>
              </Button>
              <Button disabled={isPending} variant="destructive" onPress={cancel}>
                <Text>{t("cancel")}</Text>
              </Button>
            </View>
          </CardContent>
        </Card>
        {error ? (
          <Text accessibilityRole="alert" className="text-destructive">
            {error}
          </Text>
        ) : null}
        {result !== null ? (
          <Card>
            <CardHeader>
              <CardTitle>{t("result")}</CardTitle>
            </CardHeader>
            <CardContent>
              <Text selectable>{JSON.stringify(result, null, 2)}</Text>
            </CardContent>
          </Card>
        ) : null}
      </View>
    </ScrollView>
  );
}
