import * as React from "react";
import { usePlatformI18n, type Locale } from "@/lib/i18n";
import enMessages from "./messages/en.json";
import frMessages from "./messages/fr.json";
import arMessages from "./messages/ar.json";

const messagesByLocale: Readonly<Record<Locale, unknown>> = {
  en: enMessages,
  fr: frMessages,
  ar: arMessages,
};

function messageAt(messages: unknown, key: string): string | undefined {
  let value: unknown = messages;
  for (const segment of key.split(".")) {
    if (!value || typeof value !== "object") return undefined;
    value = Reflect.get(value, segment);
  }
  return typeof value === "string" ? value : undefined;
}

/**
 * Local fragment translator (A03): reads features/wallet/messages/*.json
 * directly. A12 folds these fragments into the shared mobile catalogs;
 * until then the screen stays fully localized from its own fragment.
 */
export function useWalletTranslations() {
  const { locale } = usePlatformI18n();
  return React.useCallback(
    (key: string, values?: Readonly<Record<string, string | number>>) => {
      const message = messageAt(messagesByLocale[locale], key) ?? messageAt(enMessages, key) ?? key;
      if (!values) return message;
      return message.replace(/\{([a-zA-Z0-9_]+)\}/g, (token, name: string) =>
        name in values ? String(values[name]) : token,
      );
    },
    [locale],
  );
}

export type WalletTranslator = ReturnType<typeof useWalletTranslations>;
