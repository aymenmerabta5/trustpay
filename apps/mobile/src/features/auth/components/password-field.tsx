import * as React from "react";
import { Pressable } from "react-native";
import { Text } from "@/components/ui/text";
import { useSurfaceTranslations } from "@/lib/translations";
import { AuthTextField, type AuthTextFieldProps } from "./auth-text-field";

/**
 * Secure auth input with a visibility toggle. Autofill hints are supplied by
 * the caller so sign-in ("current-password") and creation flows
 * ("new-password") stay distinguishable to the platform credential manager.
 */
export function PasswordField({
  description,
  maxLength = 64,
  ...props
}: Omit<AuthTextFieldProps, "secureTextEntry" | "labelAccessory">): React.JSX.Element {
  const t = useSurfaceTranslations("common");
  const [visible, setVisible] = React.useState(false);
  return (
    <AuthTextField
      {...props}
      maxLength={maxLength}
      description={description}
      secureTextEntry={!visible}
      labelAccessory={
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t(visible ? "hidePassword" : "showPassword")}
          accessibilityState={{ disabled: props.disabled, selected: visible }}
          className="min-h-11 justify-center px-1"
          disabled={props.disabled}
          onPress={() => setVisible((current) => !current)}
        >
          <Text className="text-xs font-medium text-muted-foreground">
            {t(visible ? "hidePassword" : "showPassword")}
          </Text>
        </Pressable>
      }
    />
  );
}
