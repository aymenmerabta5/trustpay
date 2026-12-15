import { View } from "react-native";
import { Text } from "@/components/ui/text";
import { cn } from "@/lib/utils";
import { parseAgentInline, splitAgentMarkdown, type ChatMessage } from "../model";

/** Styles the inline Markdown the native transcript understands. */
function InlineText({ text, className }: { text: string; className?: string }): React.JSX.Element {
  return (
    <Text selectable className={className}>
      {parseAgentInline(text).map((part, index) =>
        part.kind === "text" ? (
          part.text
        ) : (
          <Text
            key={index}
            className={cn(
              part.kind === "bold" && "font-semibold",
              part.kind === "italic" && "italic",
              part.kind === "code" && "font-mono",
            )}
          >
            {part.text}
          </Text>
        ),
      )}
    </Text>
  );
}

export function AgentMessage({
  message,
  assistantLabel,
  userLabel,
}: {
  message: ChatMessage;
  assistantLabel: string;
  userLabel: string;
}): React.JSX.Element {
  const isUser = message.role === "user";
  return (
    <View className={cn("gap-1", isUser ? "items-end" : "items-start")}>
      <Text className={cn("text-xs font-medium text-muted-foreground", isUser && "text-end")}>
        {isUser ? userLabel : assistantLabel}
      </Text>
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
                <InlineText key={index} text={segment.text} className="leading-6 text-foreground" />
              ),
            )}
          </View>
        )}
      </View>
    </View>
  );
}
