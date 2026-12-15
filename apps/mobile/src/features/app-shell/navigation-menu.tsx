import * as React from "react";
import { Modal, Pressable, ScrollView, View } from "react-native";
import { Link, usePathname } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { BrandWordmark } from "@/components/brand-wordmark";
import { LocaleSwitcher, usePlatformI18n } from "@/lib/i18n";
import { useHeaderIdentity } from "./queries";
import { useSignOut } from "./use-sign-out";
import { useShellTheme } from "./use-shell-theme";
import { useReducedMotion } from "./use-reduced-motion";
import { getInitials } from "./model";
import { visibleShellNavigationGroups } from "./navigation";
import { MenuIdentityCard } from "./components/menu-identity-card";
import { MenuSection } from "./components/menu-section";
import { MenuThemeControl } from "./components/menu-theme-control";

/**
 * Native equivalent of the web workspace sidebar: one drawer-style surface
 * that exposes the whole information architecture (workspace, TrustPay,
 * admin hub, account) plus appearance, language, and session actions.
 */
export function NavigationMenu({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}): React.JSX.Element {
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const { t, direction } = usePlatformI18n();
  const { user, isAdmin } = useHeaderIdentity();
  const { pending, signOut } = useSignOut();
  const reducedMotion = useReducedMotion();
  const { theme, setTheme } = useShellTheme();
  const isAuthed = Boolean(user);
  const groups = visibleShellNavigationGroups({ isAuthed, isAdmin });

  return (
    <Modal
      visible={open}
      transparent
      animationType={reducedMotion ? "none" : "fade"}
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View className="flex-1 flex-row bg-foreground/50" style={{ direction }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("appShell.menu.close")}
          onPress={onClose}
          className="absolute inset-0"
        />
        <View
          accessibilityViewIsModal
          accessibilityLabel={t("appShell.menu.title")}
          onAccessibilityEscape={onClose}
          className="h-full w-[86%] max-w-[360px] bg-background"
          style={{ paddingTop: insets.top, paddingBottom: insets.bottom }}
        >
          <View className="flex-row items-center justify-between px-4 py-3">
            <BrandWordmark />
            <Button
              variant="ghost"
              size="icon"
              accessibilityLabel={t("appShell.menu.close")}
              onPress={onClose}
            >
              <Text accessible={false} className="text-xl">
                ✕
              </Text>
            </Button>
          </View>
          <ScrollView
            className="flex-1"
            contentContainerClassName="gap-5 px-3 pb-6"
            keyboardShouldPersistTaps="handled"
          >
            {isAuthed ? (
              <MenuIdentityCard
                name={user?.name}
                email={user?.email}
                initials={getInitials(user?.name, user?.email)}
                fallbackName={t("appShell.menu.account")}
              />
            ) : null}

            {groups.map((group) => (
              <MenuSection key={group} group={group} pathname={pathname} onNavigate={onClose} />
            ))}

            {!isAuthed ? (
              <View className="gap-2 px-1">
                <Link href="/auth/sign-in" asChild onPress={onClose}>
                  <Button accessibilityRole="link">
                    <Text>{t("header.signIn")}</Text>
                  </Button>
                </Link>
                <Link href="/auth/sign-up" asChild onPress={onClose}>
                  <Button variant="outline" accessibilityRole="link">
                    <Text>{t("header.signUp")}</Text>
                  </Button>
                </Link>
              </View>
            ) : null}

            <View className="gap-2">
              <Text className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                {t("localeSwitcher.label")}
              </Text>
              <LocaleSwitcher />
            </View>
            <MenuThemeControl theme={theme} onThemeChange={setTheme} />

            {isAuthed ? (
              <Button
                variant="outline"
                accessibilityLabel={t("navigation.signOut")}
                isLoading={pending}
                disabled={pending}
                onPress={() => void signOut()}
              >
                {t("navigation.signOut")}
              </Button>
            ) : null}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
