import type * as React from "react";
import { View, type TextInput, type TextInputProps } from "react-native";
import { Input } from "@/components/ui/input";
import { Text } from "@/components/ui/text";
function firstError(errors: readonly unknown[]): string | null {
  for (const error of errors) {
    if (typeof error === "string" && error) return error;
    if (
      error &&
      typeof error === "object" &&
      "message" in error &&
      typeof error.message === "string"
    )
      return error.message;
  }
  return null;
}
export interface NativeFormFieldProps {
  label: string;
  value: string;
  onChange(value: string): void;
  onBlur(): void;
  errors: readonly unknown[];
  secureTextEntry?: boolean;
  disabled?: boolean;
  maxLength?: number;
  description?: string;
  placeholder?: string;
  keyboardType?: TextInputProps["keyboardType"];
  autoCapitalize?: TextInputProps["autoCapitalize"];
  multiline?: boolean;
  numberOfLines?: number;
  autoComplete?: TextInputProps["autoComplete"];
  textContentType?: TextInputProps["textContentType"];
  returnKeyType?: TextInputProps["returnKeyType"];
  onSubmitEditing?: TextInputProps["onSubmitEditing"];
  autoFocus?: boolean;
  inputRef?: React.Ref<TextInput>;
  /** Optional control rendered opposite the label (e.g. a "Forgot?" link). */
  labelAccessory?: React.ReactNode;
}
export function NativeFormField({
  label,
  value,
  onChange,
  onBlur,
  errors,
  secureTextEntry,
  disabled,
  maxLength,
  description,
  placeholder,
  keyboardType,
  autoCapitalize,
  multiline,
  numberOfLines,
  autoComplete,
  textContentType,
  returnKeyType,
  onSubmitEditing,
  autoFocus,
  inputRef,
  labelAccessory,
}: NativeFormFieldProps): React.JSX.Element {
  const error = firstError(errors);
  return (
    <View className="gap-2">
      <View className="flex-row items-center justify-between gap-2">
        <Text className="text-sm font-medium">{label}</Text>
        {labelAccessory ?? null}
      </View>
      <Input
        ref={inputRef}
        accessibilityLabel={label}
        value={value}
        onChangeText={onChange}
        onBlur={onBlur}
        secureTextEntry={secureTextEntry}
        editable={!disabled}
        maxLength={maxLength}
        placeholder={placeholder}
        keyboardType={keyboardType}
        autoCapitalize={autoCapitalize}
        multiline={multiline}
        numberOfLines={numberOfLines}
        autoComplete={autoComplete}
        textContentType={textContentType}
        returnKeyType={returnKeyType}
        onSubmitEditing={onSubmitEditing}
        autoFocus={autoFocus}
        textAlignVertical={multiline ? "top" : undefined}
        className={multiline ? "h-auto min-h-24 py-2" : undefined}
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
