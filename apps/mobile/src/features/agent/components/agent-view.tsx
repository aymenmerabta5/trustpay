import * as React from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Link } from "expo-router";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import { cn } from "@/lib/utils";
import type { NamespaceTranslate } from "@/lib/i18n";
import type { ChatMessage } from "../model";
import { AgentTranscript } from "./agent-transcript";

export interface AgentViewProps {
  isPending: boolean;
  isAuthenticated: boolean;
  responding: boolean;
  error: Error | null;
  messages: readonly ChatMessage[];
  composer: React.ReactNode;
  onSelectPrompt(prompt: string): void;
  t: NamespaceTranslate<"agent">;
}

export function AgentView({
  isPending,
  isAuthenticated,
  responding,
  error,
  messages,
  composer,
  onSelectPrompt,
  t,
}: AgentViewProps): React.JSX.Element {
  const insets = useSafeAreaInsets();

  if (isPending)
    return (
      <View className="flex-1 items-center justify-center bg-background">
        <ActivityIndicator accessibilityLabel={t("loadingAccount")} />
      </View>
    );

  if (!isAuthenticated) {
    return (
      <View className="flex-1 justify-center bg-background p-6">
        <Card className="rounded-2xl">
          <CardHeader>
            <View
              accessible={false}
              className="mb-1 size-12 items-center justify-center rounded-2xl bg-brand-soft"
            >
              <Text className="text-2xl text-brand">✦</Text>
            </View>
            <CardTitle>{t("signInTitle")}</CardTitle>
            <CardDescription>{t("signInDescription")}</CardDescription>
          </CardHeader>
          <CardContent>
            <Link href="/auth/sign-in" asChild>
              <Button>
                <Text>{t("signIn")}</Text>
              </Button>
            </Link>
          </CardContent>
        </Card>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      className="flex-1 bg-background"
    >
      <View className="flex-1 gap-4 p-5">
        <View className="gap-1">
          <View className="flex-row items-center gap-2">
            <View aria-hidden className="size-1.5 rounded-full bg-brand" />
            <Text className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              {t("durableBadge")}
            </Text>
          </View>
          <Text accessibilityRole="header" className="text-2xl font-bold">
            {t("title")}
          </Text>
          <Text className="text-sm text-muted-foreground">{t("webDescription")}</Text>
          <Text className="text-xs text-muted-foreground">{t("simulatedBadge")}</Text>
        </View>

        <Card className="flex-1 gap-0 overflow-hidden rounded-2xl py-0">
          <View className="flex-row items-center justify-between gap-2 border-b border-border px-4 py-3">
            <Text className="text-sm font-semibold">{t("conversationTitle")}</Text>
            <View className="flex-row items-center gap-1.5">
              <View
                accessible={false}
                className={cn("size-2 rounded-full", responding ? "bg-warning" : "bg-success")}
              />
              <Text className="text-xs text-muted-foreground">
                {responding ? t("statusThinking") : t("statusOnline")}
              </Text>
            </View>
          </View>

          <AgentTranscript
            messages={messages}
            responding={responding}
            error={error}
            onSelectPrompt={onSelectPrompt}
            t={t}
          />

          <View
            className="border-t border-border p-3"
            style={{ paddingBottom: Math.max(insets.bottom, 12) }}
          >
            {composer}
          </View>
        </Card>
      </View>
    </KeyboardAvoidingView>
  );
}
