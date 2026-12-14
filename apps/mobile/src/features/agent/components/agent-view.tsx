import * as React from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import { Link } from "expo-router";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import type { ChatMessage } from "../model";
import { AgentMessage } from "./agent-message";
import type { NamespaceTranslate } from "@/lib/i18n";
export interface AgentViewProps {
  isPending: boolean;
  isAuthenticated: boolean;
  responding: boolean;
  error: Error | null;
  messages: readonly ChatMessage[];
  composer: React.ReactNode;
  t: NamespaceTranslate<"agent">;
}
export function AgentView({
  isPending,
  isAuthenticated,
  responding,
  error,
  messages,
  composer,
  t,
}: AgentViewProps): React.JSX.Element {
  const scrollRef = React.useRef<ScrollView>(null);
  const pinnedToBottom = React.useRef(true);

  if (isPending)
    return (
      <View className="flex-1 items-center justify-center">
        <ActivityIndicator accessibilityLabel={t("loadingAccount")} />
      </View>
    );
  if (!isAuthenticated) {
    return (
      <View className="flex-1 justify-center bg-background p-6">
        <Card>
          <CardHeader>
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

  const handleScroll = (event: NativeSyntheticEvent<NativeScrollEvent>): void => {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    pinnedToBottom.current = contentSize.height - (contentOffset.y + layoutMeasurement.height) < 48;
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      className="flex-1 bg-background"
    >
      <View className="flex-1 p-4">
        <Card className="flex-1">
          <CardHeader>
            <View className="flex-row flex-wrap items-center gap-2">
              <CardTitle>{t("title")}</CardTitle>
              <Badge variant="secondary">{t("durableBadge")}</Badge>
            </View>
            <CardDescription>{t("mobileDescription")}</CardDescription>
          </CardHeader>
          <CardContent className="flex-1 gap-3">
            <ScrollView
              ref={scrollRef}
              accessibilityLabel={t("conversationLabel")}
              accessibilityLiveRegion="polite"
              className="flex-1 rounded-xl border p-3"
              keyboardShouldPersistTaps="handled"
              onScroll={handleScroll}
              scrollEventThrottle={64}
              onContentSizeChange={() => {
                if (pinnedToBottom.current)
                  scrollRef.current?.scrollToEnd({ animated: !responding });
              }}
            >
              {messages.length === 0 ? (
                <View className="gap-2 py-8">
                  <Text className="text-center text-muted-foreground">{t("empty")}</Text>
                  <Text className="text-center text-sm text-muted-foreground">
                    {t("conversationDescription")}
                  </Text>
                </View>
              ) : (
                messages.map((message) => <AgentMessage key={message.id} message={message} />)
              )}
              {responding ? (
                <View className="mb-3 flex-row items-center gap-2">
                  <ActivityIndicator size="small" />
                  <Text className="text-sm text-muted-foreground">{t("streaming")}</Text>
                </View>
              ) : null}
            </ScrollView>
            {error ? (
              <View accessibilityLiveRegion="assertive" className="gap-1">
                <Text accessibilityRole="alert" className="text-sm font-medium text-destructive">
                  {t("requestError")}
                </Text>
                <Text selectable className="text-xs text-muted-foreground">
                  {error.message}
                </Text>
              </View>
            ) : null}
            {composer}
          </CardContent>
        </Card>
      </View>
    </KeyboardAvoidingView>
  );
}
