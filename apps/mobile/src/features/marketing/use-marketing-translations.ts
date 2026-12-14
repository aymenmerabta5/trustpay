import * as React from "react";
import { translate, usePlatformI18n, type Locale, type TranslationKey } from "@/lib/i18n";
import arMessages from "./messages/ar.json";
import enMessages from "./messages/en.json";
import frMessages from "./messages/fr.json";

const messagesByLocale: Readonly<Record<Locale, unknown>> = {
  en: enMessages,
  fr: frMessages,
  ar: arMessages,
};

const NAMESPACE = "trustpay.marketing";

function messageAt(messages: unknown, key: string): string | undefined {
  let value: unknown = messages;
  for (const segment of key.split(".")) {
    if (!value || typeof value !== "object") return undefined;
    value = Reflect.get(value, segment);
  }
  return typeof value === "string" ? value : undefined;
}

function interpolate(message: string, values?: MarketingTranslationValues): string {
  if (!values) return message;
  return message.replace(/\{([a-zA-Z0-9_]+)\}/g, (token, name: string) =>
    name in values ? String(values[name]) : token,
  );
}

export type MarketingTranslationValues = Readonly<Record<string, string | number>>;
export type MarketingTranslator = (key: string, values?: MarketingTranslationValues) => string;

/**
 * Translates the marketing landing from its feature fragment
 * (`features/marketing/messages/*.json`) and falls back to the shared mobile
 * catalogs so existing `trustpay.marketing` keys stay reusable. The fragment is
 * folded into the base catalogs at integration time by `merge-messages.ts`.
 */
export function useMarketingTranslations(): MarketingTranslator {
  const { locale } = usePlatformI18n();
  return React.useCallback(
    (key: string, values?: MarketingTranslationValues) => {
      const path = `${NAMESPACE}.${key}`;
      const message =
        messageAt(messagesByLocale[locale], path) ?? translate(locale, path as TranslationKey);
      return interpolate(message, values);
    },
    [locale],
  );
}
