import type * as React from "react";
import { View } from "react-native";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Text } from "@/components/ui/text";
import type { AgentPromptForm } from "../use-agent-prompt";

export function AgentPromptView({
  form,
  pending,
  label,
  placeholder,
  working,
  submitLabel,
}: {
  form: AgentPromptForm;
  pending: boolean;
  label: string;
  placeholder: string;
  working: string;
  submitLabel: string;
}): React.JSX.Element {
  return (
    <View className="gap-2">
      <form.Field name="message">
        {(field) => (
          <View className="flex-row items-end gap-2">
            <Input
              className="flex-1 rounded-2xl"
              value={field.state.value}
              placeholder={placeholder}
              accessibilityLabel={label}
              onChangeText={field.handleChange}
              onBlur={field.handleBlur}
              editable={!pending}
              maxLength={65536}
            />
            <form.Subscribe selector={(state) => Boolean(state.values.message.trim())}>
              {(hasMessage) => (
                <Button
                  size="icon"
                  className="rounded-full"
                  disabled={pending || !hasMessage}
                  isLoading={pending}
                  accessibilityLabel={pending ? working : submitLabel}
                  onPress={() => void form.handleSubmit()}
                >
                  {pending ? null : (
                    <Text className="text-lg font-semibold text-primary-foreground">↑</Text>
                  )}
                </Button>
              )}
            </form.Subscribe>
          </View>
        )}
      </form.Field>
      <form.Subscribe selector={(state) => state.errorMap.onSubmit}>
        {(error) =>
          error ? (
            <Text accessibilityRole="alert" className="text-sm text-destructive">
              {String(error)}
            </Text>
          ) : null
        }
      </form.Subscribe>
    </View>
  );
}
