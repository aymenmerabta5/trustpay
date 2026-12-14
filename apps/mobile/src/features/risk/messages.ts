import arMessages from "./i18n/ar.json";
import enMessages from "./i18n/en.json";
import frMessages from "./i18n/fr.json";

/**
 * Feature-local `risk` fragment catalogs (Wave 1 convention: mobile ships
 * per-feature i18n/{en,fr,ar}.json and must not edit the shared catalogs;
 * the Wave 3 integrator merges them into the global files).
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
  | "challenge.retry";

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
