import type { Locale } from "@/lib/i18n";
import arMessages from "./messages/ar.json";
import enMessages from "./messages/en.json";
import frMessages from "./messages/fr.json";

/**
 * Feature-local `adminNative` fragment catalogs. The shared mobile catalogs
 * must not be edited by slices; the integrator folds these fragments in with
 * `apps/mobile/scripts/merge-messages.ts --write` at integration checkpoints.
 */
type AdminNativeMessages = (typeof enMessages)["adminNative"];

type LeafKeys<Value, Prefix extends string = ""> = Value extends string
  ? Prefix
  : {
      [Key in keyof Value & string]: LeafKeys<
        Value[Key],
        Prefix extends "" ? Key : `${Prefix}.${Key}`
      >;
    }[keyof Value & string];

export type AdminNativeKey = LeafKeys<AdminNativeMessages>;
export type AdminNativeValues = Readonly<Record<string, string | number>>;
export type AdminNativeTranslate = (key: AdminNativeKey, values?: AdminNativeValues) => string;

const catalogs: Readonly<Record<Locale, unknown>> = {
  en: enMessages,
  fr: frMessages,
  ar: arMessages,
};

function lookup(catalog: unknown, key: string): string | null {
  let node: unknown = catalog;
  for (const part of key.split(".")) {
    if (typeof node !== "object" || node === null) return null;
    node = (node as Record<string, unknown>)[part];
  }
  return typeof node === "string" ? node : null;
}

function interpolate(message: string, values?: AdminNativeValues): string {
  if (!values) return message;
  return message.replace(/\{([a-zA-Z0-9_]+)\}/g, (token, name: string) =>
    name in values ? String(values[name]) : token,
  );
}

export function translateAdminNative(
  locale: Locale,
  key: AdminNativeKey,
  values?: AdminNativeValues,
): string {
  const path = `adminNative.${key}`;
  const message = lookup(catalogs[locale], path) ?? lookup(enMessages, path) ?? key;
  return interpolate(message, values);
}
