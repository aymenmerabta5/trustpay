import arMessages from "./messages/ar.json";
import enMessages from "./messages/en.json";
import frMessages from "./messages/fr.json";

/**
 * Feature-local `risk` fragment catalogs (mobile convention: per-feature
 * messages/{en,fr,ar}.json; Wave 3 integrator folded them into the global
 * catalogs via apps/mobile/scripts/merge-messages.ts --write).
 */
export type RiskLocale = "en" | "fr" | "ar";

export type RiskMessages = (typeof enMessages)["risk"];

export type RiskMessageKey =
  | "challenge.title"
  | "challenge.description"
  | "challenge.amount"
  | "challenge.reason"
  | "challenge.score"
  | "challenge.expiresAt"
  | "challenge.codeLabel"
  | "challenge.codePlaceholder"
  | "challenge.codeRequired"
  | "challenge.verify"
  | "challenge.success"
  | "challenge.alreadyVerified"
  | "challenge.consumed"
  | "challenge.expired"
  | "challenge.locked"
  | "challenge.invalidCode"
  | "challenge.loadError"
  | "challenge.loading"
  | "challenge.retry"
  | "challenge.demoCode"
  | "challenge.continuePayment"
  | "challenge.cancel";

export type RiskTranslate = (
  key: RiskMessageKey,
  values?: Readonly<Record<string, string | number>>,
) => string;

const catalogs: Readonly<Record<RiskLocale, RiskMessages>> = {
  en: enMessages.risk,
  fr: frMessages.risk,
  ar: arMessages.risk,
};

function messageAt(messages: RiskMessages, key: RiskMessageKey): string | undefined {
  let value: unknown = messages;
  for (const segment of key.split(".")) {
    if (!value || typeof value !== "object") return undefined;
    value = Reflect.get(value, segment);
  }
  return typeof value === "string" ? value : undefined;
}

export function createRiskTranslator(locale: RiskLocale): RiskTranslate {
  return (key, values) => {
    const message = messageAt(catalogs[locale], key) ?? messageAt(catalogs.en, key) ?? key;
    if (!values) return message;
    return message.replace(/\{([a-zA-Z0-9_]+)\}/g, (token, name: string) =>
      name in values ? String(values[name]) : token,
    );
  };
}
