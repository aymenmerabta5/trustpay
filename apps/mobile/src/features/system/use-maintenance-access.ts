import { useState } from "react";
import { useForm } from "@tanstack/react-form";
import { useRouter } from "expo-router";
import { isMaintenanceTokenWellFormed, type MaintenanceAccessOutcome } from "./model";
import { submitMaintenanceAccess } from "./mutations";
import { useSystemTranslations } from "./use-system-translations";

export function useMaintenanceAccess() {
  const t = useSystemTranslations();
  const router = useRouter();
  const [expanded, setExpanded] = useState(false);
  const [outcome, setOutcome] = useState<MaintenanceAccessOutcome | null>(null);

  const form = useForm({
    defaultValues: { token: "" },
    validators: {
      onSubmit: ({ value }) =>
        isMaintenanceTokenWellFormed(value.token) ? undefined : t("maintenanceAccess.tokenLength"),
    },
    onSubmit: async ({ value }) => {
      setOutcome(null);
      const result = await submitMaintenanceAccess(value.token);
      if (result.kind === "success") {
        form.reset();
        router.replace("/");
        return;
      }
      setOutcome(result);
    },
  });

  return {
    t,
    form,
    expanded,
    outcome,
    clearOutcome: () => setOutcome(null),
    toggleExpanded: () => setExpanded((current) => !current),
    submit: () => {
      void form.handleSubmit();
    },
  };
}
