import * as React from "react";
import { View } from "react-native";
import { Link } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "@/components/ui/text";
import { Button } from "@/components/ui/button";
import { BrandWordmark } from "@/components/brand-wordmark";
import { NavigationMenu } from "./navigation-menu";
import { GuideButton } from "./components/guide-button";
import { NotificationBellButton } from "./components/notification-bell-button";
import { useShellHeader } from "./use-shell-header";

/** Three-bar glyph drawn with views so no icon dependency is required. */
function MenuGlyph(): React.JSX.Element {
  return (
    <View accessible={false} className="w-5 gap-1">
      <View className="h-0.5 w-full rounded-full bg-foreground" />
      <View className="h-0.5 w-full rounded-full bg-foreground" />
      <View className="h-0.5 w-3.5 rounded-full bg-foreground" />
    </View>
  );
}

/**
 * Native app header: safe-area aware, shows the section title plus a back
 * affordance on pushed/deep-linked screens, the unread notification bell, and
 * the shell navigation menu (the sidebar equivalent) from every screen.
 */
export function Header(): React.JSX.Element {
  const insets = useSafeAreaInsets();
  const {
    t,
    backAction,
    backGlyph,
    goBack,
    title,
    menuOpen,
    openMenu,
    closeMenu,
    isAuthed,
    unreadNotifications,
    openNotifications,
  } = useShellHeader();

  return (
    <View className="border-b border-border bg-background" style={{ paddingTop: insets.top }}>
      <View className="min-h-14 flex-row items-center gap-2 px-2">
        {backAction ? (
          <Button
            variant="ghost"
            size="icon"
            accessibilityLabel={t("common.back")}
            onPress={goBack}
          >
            <Text accessible={false} className="text-2xl leading-none">
              {backGlyph}
            </Text>
          </Button>
        ) : (
          <Link href="/" asChild>
            <Button variant="ghost" size="sm" accessibilityLabel={t("header.home")}>
              <BrandWordmark />
            </Button>
          </Link>
        )}
        <View className="min-w-0 flex-1">
          <Text accessibilityRole="header" numberOfLines={1} className="text-base font-semibold">
            {title}
          </Text>
        </View>
        {isAuthed ? <GuideButton accessibilityLabel={t("agent.openAssistant")} /> : null}
        {isAuthed ? (
          <NotificationBellButton
            unreadCount={unreadNotifications}
            onPress={openNotifications}
            accessibilityLabel={t("header.notifications")}
          />
        ) : null}
        <Button
          variant="ghost"
          size="icon"
          accessibilityLabel={t("appShell.menu.open")}
          accessibilityState={{ expanded: menuOpen }}
          onPress={openMenu}
        >
          <MenuGlyph />
        </Button>
      </View>
      <NavigationMenu open={menuOpen} onClose={closeMenu} />
    </View>
  );
}
