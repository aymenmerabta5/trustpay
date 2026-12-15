import type { Locale } from "@/lib/i18n";
import enMessages from "./messages/en.json";
import frMessages from "./messages/fr.json";
import arMessages from "./messages/ar.json";

/**
 * Feature-local copy (A12). The shared mobile catalogs are owned by the
 * integrator; this module reads the fragment shipped next to the feature until
 * it is folded into `src/i18n/messages/*`. Only push-permission copy lives
 * here — the rest of the notifications namespace already ships in the shared
 * catalogs.
 */
const messagesByLocale = { en: enMessages, fr: frMessages, ar: arMessages } as const;

type NotificationsCatalog = (typeof enMessages)["notifications"];
export type PushMessageKey = keyof NotificationsCatalog & string;

export function createPushTranslate(locale: Locale): (key: PushMessageKey) => string {
  const catalog: NotificationsCatalog = messagesByLocale[locale].notifications;
  const fallback: NotificationsCatalog = enMessages.notifications;
  return (key) => catalog[key] ?? fallback[key] ?? key;
}

export type PushPermissionStatus = "unsupported" | "undetermined" | "granted" | "denied";
