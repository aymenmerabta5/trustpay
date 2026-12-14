import { View } from "react-native";
import { Card, CardContent } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import { splitAgentMarkdown, type ChatMessage } from "../model";

export function AgentMessage({ message }: { message: ChatMessage }): React.JSX.Element {
  return (
    <View className={message.role === "user" ? "mb-3 items-end" : "mb-3 items-start"}>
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
  );
}
