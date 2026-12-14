import { useCallback } from "react";
import { usePlatformI18n } from "@/lib/i18n";
import { translateAdminNative, type AdminNativeTranslate } from "./messages";

export function useAdminNativeT(): AdminNativeTranslate {
  const { locale } = usePlatformI18n();
  return useCallback((key, values) => translateAdminNative(locale, key, values), [locale]);
}
