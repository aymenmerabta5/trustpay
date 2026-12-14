import { View } from "react-native";
import { Text } from "@/components/ui/text";
import { cn } from "@/lib/utils";
import { splitAgentMarkdown, type ChatMessage } from "../model";

export function AgentMessage({
  message,
  assistantLabel,
}: {
  message: ChatMessage;
  assistantLabel: string;
}): React.JSX.Element {
  const isUser = message.role === "user";
  return (
    <View className={cn("gap-1", isUser ? "items-end" : "items-start")}>
      {isUser ? null : (
        <Text className="text-xs font-medium text-muted-foreground">{assistantLabel}</Text>
      )}
      <View
        className={cn(
          "max-w-[86%] rounded-2xl px-4 py-2.5",
          isUser ? "bg-primary" : "border border-border bg-card",
        )}
      >
        {isUser ? (
          <Text selectable className="leading-6 text-primary-foreground">
            {message.text}
          </Text>
        ) : (
          <View className="gap-2">
            {splitAgentMarkdown(message.text).map((segment, index) =>
              segment.kind === "code" ? (
                <View key={index} className="rounded-lg bg-muted px-2.5 py-2">
                  <Text selectable className="font-mono text-xs text-foreground">
                    {segment.text}
                  </Text>
                </View>
              ) : (
                <Text key={index} selectable className="leading-6 text-foreground">
                  {segment.text}
                </Text>
              ),
            )}
          </View>
        )}
      </View>
    </View>
  );
}
