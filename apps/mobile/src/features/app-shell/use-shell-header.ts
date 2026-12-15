import { useCallback, useState } from "react";
import { Platform } from "react-native";
import { usePathname, useRouter } from "expo-router";
import { usePlatformI18n } from "@/lib/i18n";
import { useHeaderIdentity } from "./queries";
import { useNotificationBell } from "./use-notification-bell";
import { shellBackAction, shellRouteTitleKey, type ShellBackAction } from "./navigation";

export interface ShellHeaderModel {
  t: ReturnType<typeof usePlatformI18n>["t"];
  backAction: ShellBackAction;
  backGlyph: string;
  goBack(): void;
  title: string;
  menuOpen: boolean;
  openMenu(): void;
  closeMenu(): void;
  isAuthed: boolean;
  unreadNotifications: number;
  openNotifications(): void;
}

/**
 * Header workflow: owns the menu disclosure, the back policy, the localized
 * title, and the notification-bell projection so the header stays a view.
 */
export function useShellHeader(): ShellHeaderModel {
  const pathname = usePathname();
  const router = useRouter();
  const { t, direction } = usePlatformI18n();
  const { user } = useHeaderIdentity();
  const bell = useNotificationBell();
  const [menuOpen, setMenuOpen] = useState(false);
  const isAuthed = Boolean(user);

  const backAction = shellBackAction(pathname, router.canGoBack());
  const backGlyph =
    Platform.OS === "ios" ? (direction === "rtl" ? "›" : "‹") : direction === "rtl" ? "→" : "←";

  const goBack = useCallback(() => {
    if (backAction === "history") router.back();
    else if (backAction === "home") router.replace(user ? "/dashboard" : "/");
  }, [backAction, router, user]);
  const openMenu = useCallback(() => setMenuOpen(true), []);
  const closeMenu = useCallback(() => setMenuOpen(false), []);

  return {
    t,
    backAction,
    backGlyph,
    goBack,
    title: t(shellRouteTitleKey(pathname)),
    menuOpen,
    openMenu,
    closeMenu,
    isAuthed,
    unreadNotifications: bell.unreadCount,
    openNotifications: bell.open,
  };
}
