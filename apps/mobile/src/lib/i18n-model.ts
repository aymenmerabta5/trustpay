import arMessages from "../i18n/messages/ar.json";
import enMessages from "../i18n/messages/en.json";
import frMessages from "../i18n/messages/fr.json";
// Wave 1 (A12): feature fragments shipped under
// `src/features/<feature>/messages/<locale>.json` are statically merged here
// for the shell-owned features. Other slices' fragments are folded into the
// base catalogs at integration time by `apps/mobile/scripts/merge-messages.ts`
// (see `src/i18n/FRAGMENTS.md`); new statically-merged namespaces are added
// here alongside their fragment files.
import appShellArMessages from "../features/app-shell/messages/ar.json";
import appShellEnMessages from "../features/app-shell/messages/en.json";
import appShellFrMessages from "../features/app-shell/messages/fr.json";
import biometricArMessages from "../features/biometric/messages/ar.json";
import biometricEnMessages from "../features/biometric/messages/en.json";
import biometricFrMessages from "../features/biometric/messages/fr.json";

type MessageCatalog = Readonly<Record<string, unknown>>;

function isMessageCatalog(value: unknown): value is MessageCatalog {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Deep-merge `fragment` onto `base`; fragment wins on conflict. Pure. */
export function deepMergeMessages(base: MessageCatalog, fragment: MessageCatalog): MessageCatalog {
  const merged: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(fragment)) {
    const existing = merged[key];
    merged[key] =
      isMessageCatalog(existing) && isMessageCatalog(value)
        ? deepMergeMessages(existing, value)
        : value;
  }
  return merged;
}

function mergeFeatureFragments(
  base: MessageCatalog,
  fragments: readonly MessageCatalog[],
): MessageCatalog {
  let merged = base;
  for (const fragment of fragments) merged = deepMergeMessages(merged, fragment);
  return merged;
}

const mergedEnMessages = mergeFeatureFragments(enMessages, [
  appShellEnMessages,
  biometricEnMessages,
]);
const mergedFrMessages = mergeFeatureFragments(frMessages, [
  appShellFrMessages,
  biometricFrMessages,
]);
const mergedArMessages = mergeFeatureFragments(arMessages, [
  appShellArMessages,
  biometricArMessages,
]);

export const locales = ["en", "fr", "ar"] as const;
export type Locale = (typeof locales)[number];
export type LocaleDirection = "ltr" | "rtl";
type Messages = typeof enMessages & {
  appShell: typeof appShellEnMessages.appShell;
  biometric: typeof biometricEnMessages.biometric;
};
type TranslationPath<Value> = {
  [Key in keyof Value & string]: Value[Key] extends string
    ? Key
    : Value[Key] extends Record<string, unknown>
      ? `${Key}.${TranslationPath<Value[Key]>}`
      : never;
}[keyof Value & string];
export type TranslationKey = TranslationPath<Messages>;
export type TranslationNamespace = keyof Messages & string;
export type NamespaceTranslationKey<Namespace extends TranslationNamespace> = TranslationPath<
  Messages[Namespace]
>;
export type NamespaceTranslate<Namespace extends TranslationNamespace> = (
  key: NamespaceTranslationKey<Namespace>,
  values?: TranslationValues,
) => string;
export type TranslationValues = Readonly<Record<string, string | number>>;

const messagesByLocale: Readonly<Record<Locale, Messages>> = {
  en: mergedEnMessages as Messages,
  fr: mergedFrMessages as Messages,
  ar: mergedArMessages as Messages,
};
export const localeDirection: Readonly<Record<Locale, LocaleDirection>> = {
  en: "ltr",
  fr: "ltr",
  ar: "rtl",
};

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && locales.some((locale) => locale === value);
}

function messageAt(messages: MessageCatalog, key: string): string | undefined {
  let value: unknown = messages;
  for (const segment of key.split(".")) {
    if (!value || typeof value !== "object") return undefined;
    value = Reflect.get(value, segment);
  }
  return typeof value === "string" ? value : undefined;
}

function interpolate(message: string, values?: TranslationValues): string {
  if (!values) return message;
  return message.replace(/\{([a-zA-Z0-9_]+)\}/g, (token, key: string) =>
    key in values ? String(values[key]) : token,
  );
}

export function translate(locale: Locale, key: TranslationKey, values?: TranslationValues): string {
  const localized = messageAt(messagesByLocale[locale], key);
  const fallback = messageAt(mergedEnMessages, key);
  return interpolate(localized ?? fallback ?? key, values);
}

const directionRestartMessages: Readonly<Record<Locale, string>> = {
  en: "Restart the app to apply the new text direction.",
  fr: "Redémarrez l'application pour appliquer le nouveau sens de lecture.",
  ar: "أعد تشغيل التطبيق لتطبيق اتجاه النص الجديد.",
};

/**
 * Copy for the native-only hint shown after a direction-changing locale
 * switch (`I18nManager` applies it on the next launch). Kept beside the locale
 * model so shared translation catalogs stay untouched.
 */
export function directionRestartHint(locale: Locale): string {
  return directionRestartMessages[locale];
}

export interface PlatformI18nContext {
  locale: Locale;
  direction: LocaleDirection;
  setLocale(locale: Locale): Promise<void>;
  t(key: TranslationKey, values?: TranslationValues): string;
}
