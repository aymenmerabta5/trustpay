"use client";

import * as React from "react";
import { useLocale } from "next-intl";
import { useQuery } from "@tanstack/react-query";
import { useAppForm } from "@/components/ui/form";
import {
  controlStateFormValues,
  controlStatePatchFromForm,
  EMPTY_CONTROL_STATE_FORM,
  formatMinorAmount,
} from "./model";
import { useUpdateControlStateMutation } from "./mutations";
import { controlStateQueryOptions, resolveRiskControlError } from "./queries";
import { controlStateFormSchema } from "./schema";
import { useRiskControlTranslations } from "./translations";

/**
 * Controls workflow: live kill-switch/budget state, its versioned edit form
 * and the save result. Renders nothing; the screen binds the fields.
 */
export function useControls() {
  const translate = useRiskControlTranslations();
  const locale = useLocale();
  const query = useQuery(controlStateQueryOptions());
  const update = useUpdateControlStateMutation();
  const state = query.data ?? null;

  const form = useAppForm({
    defaultValues: state ? controlStateFormValues(state) : EMPTY_CONTROL_STATE_FORM,
    validators: { onSubmit: controlStateFormSchema(translate) },
    onSubmit: async ({ value }) => {
      if (!state) return;
      await update.run({
        expectedVersion: state.version,
        patch: controlStatePatchFromForm(value),
        reason: value.reason,
      });
    },
  });

  // A successful save (or someone else's change) bumps the version; re-seed
  // the form only once per version so local edits are not overwritten.
  const syncedVersion = React.useRef<number | null>(null);
  React.useEffect(() => {
    if (!state || syncedVersion.current === state.version) return;
    syncedVersion.current = state.version;
    form.reset(controlStateFormValues(state));
  }, [state, form]);

  return {
    translate,
    locale,
    state,
    isLoading: query.isPending,
    loadErrorText: query.error
      ? (resolveRiskControlError(query.error) ?? translate("control.errorTitle"))
      : null,
    retry: () => {
      void query.refetch();
    },
    form,
    pending: update.pending,
    updatedState: update.data,
    updateErrorText: update.error
      ? (resolveRiskControlError(update.error) ?? translate("control.updateErrorTitle"))
      : null,
    resetUpdateError: update.resetError,
    spentTodayText: state ? formatMinorAmount(state.spentTodayMinor, locale) : null,
    dailyBudgetText: state ? formatMinorAmount(state.dailyBudgetMinor, locale) : null,
  };
}

export type ControlsViewProps = ReturnType<typeof useControls>;
