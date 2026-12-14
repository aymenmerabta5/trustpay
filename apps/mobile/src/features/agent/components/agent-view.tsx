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
import { splitAgentMarkdown, type ChatMessage } from "../model";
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
                messages.map((message) => (
                  <View
                    key={message.id}
                    className={message.role === "user" ? "mb-3 items-end" : "mb-3 items-start"}
                  >
                    <Text className="mb-1 text-xs text-muted-foreground">{message.role}</Text>
                    <Card
                      className={
                        message.role === "user"
                          ? "max-w-[85%] gap-0 border-primary bg-primary py-0"
                          : "max-w-[85%] gap-0 bg-muted py-0"
                      }
                    >
                      <CardContent className="p-3">
                        {message.role === "user" ? (
                          <Text selectable className="text-primary-foreground">
                            {message.text}
                          </Text>
                        ) : (
                          <View className="gap-2">
                            {splitAgentMarkdown(message.text).map((segment, index) =>
                              segment.kind === "code" ? (
                                <View key={index} className="rounded-md bg-background/70 p-2">
                                  <Text selectable className="font-mono text-xs text-foreground">
                                    {segment.text}
                                  </Text>
                                </View>
                              ) : (
                                <Text key={index} selectable className="text-foreground">
                                  {segment.text}
                                </Text>
                              ),
                            )}
                          </View>
                        )}
                      </CardContent>
                    </Card>
                  </View>
                ))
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
