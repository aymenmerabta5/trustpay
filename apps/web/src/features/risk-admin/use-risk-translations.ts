"use client";

import { useTranslations as useFrameworkTranslations } from "next-intl";
import type { RiskTranslate } from "./translations";

export function useRiskTranslations(): RiskTranslate {
  const translate = useFrameworkTranslations("risk");
  return (key, values) => translate(key, values);
}
