import type * as React from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import type { MerchantTranslator } from "../use-merchant-translations";

export function MerchantErrorAlert({
  t,
  message,
}: {
  t: MerchantTranslator;
  message: string | null;
}): React.JSX.Element | null {
  if (!message) return null;
  return (
    <Alert variant="destructive" accessibilityRole="alert">
      <AlertTitle>{t("dialogs.errorTitle")}</AlertTitle>
      <AlertDescription>{message}</AlertDescription>
    </Alert>
  );
}
