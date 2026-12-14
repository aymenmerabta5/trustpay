import { useCallback } from "react";
import { usePlatformI18n } from "@/lib/i18n";
import { translateAdminNative, type AdminNativeKey, type AdminNativeValues } from "./messages";

export function useAdminNativeT(): (key: AdminNativeKey, values?: AdminNativeValues) => string {
  const { locale } = usePlatformI18n();
  return useCallback((key, values) => translateAdminNative(locale, key, values), [locale]);
}
