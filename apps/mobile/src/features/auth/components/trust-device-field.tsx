import { Pressable, View } from "react-native";
import { Text } from "@/components/ui/text";
import { cn } from "@/lib/utils";
import { useSurfaceTranslations } from "@/lib/translations";
import type { TwoFactorFormState } from "../types";

export function TrustDeviceField({
  form,
  pending,
}: {
  form: TwoFactorFormState["form"];
  pending: boolean;
}): React.JSX.Element {
  const t = useSurfaceTranslations("auth");
  return (
    <form.Field name="trustDevice">
      {(field) => (
        <Pressable
          accessibilityRole="checkbox"
          accessibilityLabel={t("twoFactor.trustDeviceLabel")}
          accessibilityHint={t("twoFactor.trustDeviceDescription")}
          accessibilityState={{ checked: field.state.value, disabled: pending }}
          className="min-h-11 flex-row items-start gap-3 py-1"
          disabled={pending}
          onPress={() => field.handleChange(!field.state.value)}
        >
          <View
            className={cn(
              "mt-0.5 size-5 items-center justify-center rounded border",
              field.state.value ? "border-primary bg-primary" : "border-input bg-background",
            )}
          >
            {field.state.value ? (
              <Text className="text-xs font-bold text-primary-foreground">✓</Text>
            ) : null}
          </View>
          <View className="flex-1 gap-0.5">
            <Text className="text-sm font-medium">{t("twoFactor.trustDeviceLabel")}</Text>
            <Text className="text-xs text-muted-foreground">
              {t("twoFactor.trustDeviceDescription")}
            </Text>
          </View>
        </Pressable>
      )}
    </form.Field>
  );
}
