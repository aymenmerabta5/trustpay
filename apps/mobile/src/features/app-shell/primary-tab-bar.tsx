import type * as React from "react";
import { Pressable, View } from "react-native";
import { usePathname, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "@/components/ui/text";
import { cn } from "@/lib/utils";
import { usePlatformI18n } from "@/lib/i18n";
import { useHeaderIdentity } from "./queries";
import { useKeyboardVisible } from "./use-keyboard-visible";
import {
  isShellPrimaryTabPath,
  normalizeShellPath,
  SHELL_PRIMARY_TABS,
  shellHrefPath,
} from "./navigation";

/**
 * Compact bottom navigation for the five primary workspace destinations,
 * the native counterpart of the web sidebar's first level. It renders only on
 * its own root screens (pushed details keep the header back affordance) and
 * hides while the keyboard is open.
 */
export function PrimaryTabBar(): React.JSX.Element | null {
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const router = useRouter();
  const { t } = usePlatformI18n();
  const { user } = useHeaderIdentity();
  const keyboardVisible = useKeyboardVisible();

  if (!user || keyboardVisible || !isShellPrimaryTabPath(pathname)) return null;

  const current = normalizeShellPath(pathname);
  return (
    <View
      accessibilityRole="tablist"
      className="flex-row border-t border-border bg-background"
      style={{ paddingBottom: insets.bottom }}
    >
      {SHELL_PRIMARY_TABS.map((tab) => {
        const active = current === shellHrefPath(tab.href);
        const label = t(tab.labelKey);
        return (
          <Pressable
            key={tab.id}
            accessibilityRole="tab"
            accessibilityLabel={label}
            accessibilityState={{ selected: active }}
            onPress={() => router.navigate(tab.href)}
            className="min-h-14 flex-1 items-center justify-center gap-1 px-1"
          >
            <View
              accessible={false}
              className={cn("h-0.5 w-6 rounded-full", active ? "bg-brand" : "bg-transparent")}
            />
            <Text
              numberOfLines={1}
              className={cn(
                "text-xs",
                active ? "font-semibold text-brand" : "text-muted-foreground",
              )}
            >
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
