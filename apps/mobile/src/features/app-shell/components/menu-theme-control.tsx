import type * as React from "react";
import { View } from "react-native";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { usePlatformI18n } from "@/lib/i18n";
import { SHELL_THEMES, type ShellTheme } from "../theme";

/** Light/dark/system segmented control shared by every shell surface. */
export function MenuThemeControl({
  theme,
  onThemeChange,
}: {
  theme: ShellTheme;
  onThemeChange: (theme: ShellTheme) => void;
}): React.JSX.Element {
  const { t } = usePlatformI18n();
  return (
    <View className="gap-2">
      <Text className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
        {t("appShell.menu.theme")}
      </Text>
      <View accessibilityRole="radiogroup" className="flex-row gap-1">
        {SHELL_THEMES.map((candidate) => (
          <Button
            key={candidate}
            size="sm"
            variant={theme === candidate ? "default" : "outline"}
            accessibilityRole="radio"
            accessibilityState={{ selected: theme === candidate }}
            accessibilityLabel={t(`theme.${candidate}`)}
            onPress={() => onThemeChange(candidate)}
          >
            {t(`theme.${candidate}`)}
          </Button>
        ))}
      </View>
    </View>
  );
}
