import type * as React from "react";
import { View, type TextInputProps } from "react-native";
import { Input } from "@/components/ui/input";
import { Text } from "@/components/ui/text";
import { firstError } from "../form-errors";

/**
 * Auth-specific native text field.
 *
 * The shared `NativeFormField` does not forward autofill, keyboard-return or
 * focus props, which the auth forms need for the platform credential managers.
 * This view keeps the same `Input`/`Text` primitives and error presentation,
 * and can be folded back into the shared field once it accepts those props.
 */
export interface AuthTextFieldProps {
  label: string;
  value: string;
  onChange(value: string): void;
  onBlur(): void;
  errors: readonly unknown[];
  description?: string;
  placeholder?: string;
  disabled?: boolean;
  secureTextEntry?: boolean;
  keyboardType?: TextInputProps["keyboardType"];
  autoCapitalize?: TextInputProps["autoCapitalize"];
  autoComplete?: TextInputProps["autoComplete"];
  textContentType?: TextInputProps["textContentType"];
  returnKeyType?: TextInputProps["returnKeyType"];
  onSubmitEditing?: TextInputProps["onSubmitEditing"];
  maxLength?: number;
  autoFocus?: boolean;
  inputRef?: React.Ref<React.ComponentRef<typeof Input>>;
  labelAccessory?: React.ReactNode;
}

export function AuthTextField({
  label,
  value,
  onChange,
  onBlur,
  errors,
  description,
  placeholder,
  disabled,
  secureTextEntry,
  keyboardType,
  autoCapitalize,
  autoComplete,
  textContentType,
  returnKeyType,
  onSubmitEditing,
  maxLength,
  autoFocus,
  inputRef,
  labelAccessory,
}: AuthTextFieldProps): React.JSX.Element {
  const error = firstError(errors);
  return (
    <View className="gap-2">
      <View className="flex-row items-center justify-between gap-2">
        <Text className="text-sm font-medium">{label}</Text>
        {labelAccessory}
      </View>
      <Input
        ref={inputRef}
        accessibilityLabel={label}
        accessibilityHint={description}
        value={value}
        onChangeText={onChange}
        onBlur={onBlur}
        secureTextEntry={secureTextEntry}
        editable={!disabled}
        maxLength={maxLength}
        placeholder={placeholder}
        keyboardType={keyboardType}
        autoCapitalize={autoCapitalize}
        autoComplete={autoComplete}
        textContentType={textContentType}
        returnKeyType={returnKeyType}
        onSubmitEditing={onSubmitEditing}
        autoFocus={autoFocus}
        autoCorrect={false}
        accessibilityState={{ disabled }}
      />
      {description ? <Text className="text-xs text-muted-foreground">{description}</Text> : null}
      {error ? (
        <Text accessibilityRole="alert" className="text-sm text-destructive">
          {error}
        </Text>
      ) : null}
    </View>
  );
}
