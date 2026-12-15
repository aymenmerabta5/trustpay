import * as React from "react";
import {
  ActivityIndicator,
  ScrollView,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Text } from "@/components/ui/text";
import type { NamespaceTranslate } from "@/lib/i18n";
import { agentErrorKind, type ChatMessage } from "../model";
import { AgentMessage } from "./agent-message";
import { AgentQuickLinks } from "./agent-quick-links";
import { AgentStarters } from "./agent-starters";

/**
 * Scrollable conversation: empty welcome, streamed messages, and the inline
 * request error. It keeps the viewport pinned to the newest message unless the
 * reader has scrolled up to review earlier replies.
 */
export function AgentTranscript({
  messages,
  responding,
  error,
  onSelectPrompt,
  t,
}: {
  messages: readonly ChatMessage[];
  responding: boolean;
  error: Error | null;
  onSelectPrompt(prompt: string): void;
  t: NamespaceTranslate<"agent">;
}): React.JSX.Element {
  const scrollRef = React.useRef<ScrollView>(null);
  const pinnedToBottom = React.useRef(true);
  const errorKind = agentErrorKind(error);

  const handleScroll = (event: NativeSyntheticEvent<NativeScrollEvent>): void => {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    pinnedToBottom.current = contentSize.height - (contentOffset.y + layoutMeasurement.height) < 48;
  };

  return (
    <>
      <ScrollView
        ref={scrollRef}
        accessibilityLabel={t("conversationLabel")}
        accessibilityLiveRegion="polite"
        className="flex-1"
        keyboardShouldPersistTaps="handled"
        onScroll={handleScroll}
        scrollEventThrottle={64}
        onContentSizeChange={() => {
          if (pinnedToBottom.current) scrollRef.current?.scrollToEnd({ animated: !responding });
        }}
      >
        <View className="gap-3 px-4 py-4">
          {messages.length === 0 ? (
            <View className="items-center gap-4 py-4">
              <View
                accessible={false}
                className="size-14 items-center justify-center rounded-2xl bg-brand-soft"
              >
                <Text className="text-2xl text-brand">✦</Text>
              </View>
              <View className="gap-1.5">
                <Text className="text-center text-lg font-semibold">{t("empty")}</Text>
                <Text className="text-center text-sm leading-6 text-muted-foreground">
                  {t("emptyDescription")}
                </Text>
              </View>
              <View className="w-full pt-1">
                <AgentStarters busy={responding} onSelectPrompt={onSelectPrompt} t={t} />
              </View>
              <AgentQuickLinks t={t} />
              <Text className="text-center text-xs leading-5 text-muted-foreground">
                {t("conversationDescription")}
              </Text>
            </View>
          ) : (
            messages.map((message) => (
              <AgentMessage
                key={message.id}
                message={message}
                assistantLabel={t("assistantRole")}
                userLabel={t("userRole")}
              />
            ))
          )}
          {responding ? (
            <View className="flex-row items-center gap-2">
              <ActivityIndicator size="small" />
              <Text className="text-sm text-muted-foreground">{t("streaming")}</Text>
            </View>
          ) : null}
        </View>
      </ScrollView>

      {error ? (
        <View accessibilityLiveRegion="assertive" className="border-t border-border px-4 py-2.5">
          <Alert variant="destructive">
            <AlertTitle>{t(`errors.${errorKind}.title`)}</AlertTitle>
            <AlertDescription>{t(`errors.${errorKind}.description`)}</AlertDescription>
          </Alert>
        </View>
      ) : null}
    </>
  );
}
