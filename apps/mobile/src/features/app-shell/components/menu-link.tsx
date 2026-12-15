import type * as React from "react";
import { Link } from "expo-router";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { usePlatformI18n } from "@/lib/i18n";
import type { ShellNavigationDestination } from "../navigation";

/** One drawer row: typed destination, active state, and a 48pt touch target. */
export function MenuLink({
  destination,
  active,
  onNavigate,
}: {
  destination: ShellNavigationDestination;
  active: boolean;
  onNavigate: () => void;
}): React.JSX.Element {
  const { t } = usePlatformI18n();
  const label = t(destination.labelKey);
  return (
    <Link href={destination.href} asChild onPress={onNavigate}>
      <Button
        variant={active ? "secondary" : "ghost"}
        accessibilityRole="link"
        accessibilityLabel={label}
        accessibilityState={{ selected: active }}
        className="min-h-12 justify-start px-3"
      >
        <Text className={active ? "font-semibold" : undefined}>{label}</Text>
      </Button>
    </Link>
  );
}
