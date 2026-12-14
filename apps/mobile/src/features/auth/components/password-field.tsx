import * as React from "react";
import { Pressable, View } from "react-native";
import { Input } from "@/components/ui/input";
import { Text } from "@/components/ui/text";
import { useSurfaceTranslations } from "@/lib/translations";
import { firstError } from "../form-errors";

export function PasswordField({
  label,
  description,
  value,
  onChange,
  onBlur,
  errors,
  disabled,
  returnKeyType,
  onSubmitEditing,
}: {
  label: string;
  description: string;
  value: string;
  onChange(value: string): void;
  onBlur(): void;
  errors: readonly unknown[];
  disabled: boolean;
  returnKeyType?: "next" | "done";
  onSubmitEditing?: () => void;
}): React.JSX.Element {
  const t = useSurfaceTranslations("common");
  const [visible, setVisible] = React.useState(false);
  const error = firstError(errors);
  return (
    <View className="gap-2">
      <View className="flex-row items-center justify-between gap-2">
        <Text className="text-sm font-medium">{label}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t(visible ? "hidePassword" : "showPassword")}
          accessibilityState={{ disabled }}
          className="min-h-11 justify-center px-1"
          disabled={disabled}
          onPress={() => setVisible((current) => !current)}
        >
          <Text className="text-xs font-medium text-muted-foreground">
            {t(visible ? "hidePassword" : "showPassword")}
          </Text>
        </Pressable>
      </View>
      <Input
        accessibilityLabel={label}
        value={value}
        onChangeText={onChange}
        onBlur={onBlur}
        secureTextEntry={!visible}
        editable={!disabled}
        maxLength={64}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType={returnKeyType}
        onSubmitEditing={onSubmitEditing}
      />
      <Text className="text-xs text-muted-foreground">{description}</Text>
      {error ? (
        <Text accessibilityRole="alert" className="text-sm text-destructive">
          {error}
        </Text>
      ) : null}
    </View>
  );
}
