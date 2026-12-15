import type * as React from "react";
import { Pressable, View } from "react-native";
import { Link, type Href } from "expo-router";
import { Text } from "@/components/ui/text";
import { cn } from "@/lib/utils";
import type { NamespaceTranslate } from "@/lib/i18n";

type QuickLinkKey = "wallet" | "send" | "request" | "merchant" | "disputes" | "statements";

const QUICK_LINKS = [
  { href: "/wallet", key: "wallet" },
  { href: "/send", key: "send" },
  { href: "/request", key: "request" },
  { href: "/merchant", key: "merchant" },
  { href: "/disputes", key: "disputes" },
  { href: "/settings/statements", key: "statements" },
] as const satisfies readonly { href: Href; key: QuickLinkKey }[];

/** Direct entry points into the features the guide talks about. */
export function AgentQuickLinks({ t }: { t: NamespaceTranslate<"agent"> }): React.JSX.Element {
  return (
    <View className="w-full gap-2">
      <Text className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {t("quickLinksTitle")}
      </Text>
      <Text className="text-xs leading-5 text-muted-foreground">{t("quickLinksDescription")}</Text>
      <View className="overflow-hidden rounded-xl border border-border">
        {QUICK_LINKS.map((item, index) => (
          <Link key={item.key} href={item.href} asChild>
            <Pressable
              accessibilityRole="link"
              className={cn(
                "min-h-11 flex-row items-center justify-between gap-3 px-3.5 py-2.5 active:bg-muted",
                index < QUICK_LINKS.length - 1 && "border-b border-border",
              )}
            >
              <Text className="min-w-0 flex-1 text-sm font-medium">
                {t(`quickLinks.${item.key}`)}
              </Text>
              <Text aria-hidden className="text-sm text-muted-foreground">
                ↗
              </Text>
            </Pressable>
          </Link>
        ))}
      </View>
    </View>
  );
}
