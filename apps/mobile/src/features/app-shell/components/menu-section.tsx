import type * as React from "react";
import { View } from "react-native";
import { Text } from "@/components/ui/text";
import { usePlatformI18n } from "@/lib/i18n";
import {
  matchesShellPath,
  SHELL_NAVIGATION_GROUP_LABELS,
  shellHrefPath,
  shellNavigationForGroup,
  type ShellNavigationGroup,
} from "../navigation";
import { MenuLink } from "./menu-link";

/** Labeled group of drawer destinations (workspace, TrustPay, admin, account). */
export function MenuSection({
  group,
  pathname,
  onNavigate,
}: {
  group: ShellNavigationGroup;
  pathname: string;
  onNavigate: () => void;
}): React.JSX.Element | null {
  const { t } = usePlatformI18n();
  const destinations = shellNavigationForGroup(group);
  if (destinations.length === 0) return null;
  return (
    <View className="gap-1">
      <Text className="px-3 text-xs font-semibold uppercase tracking-widest text-muted-foreground">
        {t(SHELL_NAVIGATION_GROUP_LABELS[group])}
      </Text>
      {destinations.map((destination) => (
        <MenuLink
          key={destination.id}
          destination={destination}
          active={matchesShellPath(pathname, shellHrefPath(destination.href))}
          onNavigate={onNavigate}
        />
      ))}
    </View>
  );
}
