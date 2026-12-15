import type * as React from "react";
import type { TextInputProps } from "react-native";
import { NativeFormField } from "@/components/form-fields/native-field";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
interface FieldState {
  state: { value: string; meta: { errors: readonly unknown[] } };
  handleChange(value: string): void;
  handleBlur(): void;
}
export function SettingsField({
  field,
  label,
  secureTextEntry = false,
  description,
  placeholder,
  disabled,
  maxLength,
  keyboardType,
  autoCapitalize,
}: {
  field: FieldState;
  label: string;
  secureTextEntry?: boolean;
  description?: string;
  placeholder?: string;
  disabled?: boolean;
  maxLength?: number;
  keyboardType?: TextInputProps["keyboardType"];
  autoCapitalize?: TextInputProps["autoCapitalize"];
}): React.JSX.Element {
  return (
    <NativeFormField
      value={field.state.value}
      label={label}
      onChange={field.handleChange}
      onBlur={field.handleBlur}
      errors={field.state.meta.errors}
      secureTextEntry={secureTextEntry}
      description={description}
      placeholder={placeholder}
      disabled={disabled}
      maxLength={maxLength}
      keyboardType={keyboardType}
      autoCapitalize={autoCapitalize ?? (secureTextEntry ? "none" : "sentences")}
    />
  );
}
export function SettingsFeedback({
  error,
  success,
  errorTitle,
  successTitle,
}: {
  error?: string | null;
  success?: string;
  errorTitle?: string;
  successTitle?: string;
}): React.JSX.Element | null {
  const isError = Boolean(error);
  return error || success ? (
    <Alert
      accessibilityRole="alert"
      accessibilityLiveRegion={isError ? "assertive" : "polite"}
      variant={isError ? "destructive" : "default"}
    >
      {isError && errorTitle ? <AlertTitle>{errorTitle}</AlertTitle> : null}
      {!isError && successTitle ? <AlertTitle>{successTitle}</AlertTitle> : null}
      <AlertDescription>{error ?? success}</AlertDescription>
    </Alert>
  ) : null;
}
