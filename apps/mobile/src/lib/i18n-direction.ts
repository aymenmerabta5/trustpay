import { I18nManager, Platform } from "react-native";
import { localeDirection, type Locale, type LocaleDirection } from "./i18n-model";

/**
 * Native direction is a reload-scoped platform flag; web can flip the
 * document immediately. Uniwind's LayoutDirection context mirrors the same
 * value so `rtl:`-aware utilities resolve without a restart.
 */
export function applyLocaleDirection(locale: Locale): void {
  const rtl = localeDirection[locale] === "rtl";
  if (Platform.OS === "web") {
    if (typeof document !== "undefined") {
      document.documentElement.lang = locale;
      document.documentElement.dir = rtl ? "rtl" : "ltr";
    }
    return;
  }
  I18nManager.allowRTL(true);
  if (I18nManager.isRTL !== rtl) I18nManager.forceRTL(rtl);
}

/**
 * True while the native layout direction still differs from the selected
 * locale direction: `I18nManager` only applies a change after an app reload.
 */
export function directionRestartPending(direction: LocaleDirection): boolean {
  if (Platform.OS === "web") return false;
  return I18nManager.isRTL !== (direction === "rtl");
}
