"use client";

import * as React from "react";
import { useAppForm } from "@/components/ui/form";
import {
  applyConditionEdits,
  editableFieldKeys,
  parseWholeNumber,
  ruleToEditorValues,
} from "./model";
import { useUpdateRuleMutation } from "./mutations";
import { resolveRiskError, useRiskRulesQuery } from "./queries";
import { ruleEditorSchema, type RuleEditorValues } from "./schema";
import type { RiskMessageKey } from "./translations";
import { useRiskTranslations } from "./use-risk-translations";
import type { RiskRule } from "./types";

const EMPTY_EDITOR: RuleEditorValues = {
  action: "hold",
  scoreContribution: "0",
  priority: "100",
  enabled: true,
  fields: {},
};

/** Risk rules workflow: enable toggles plus per-rule threshold editing. */
export function useRiskRules() {
  const translate = useRiskTranslations();
  const query = useRiskRulesQuery();
  const update = useUpdateRuleMutation();
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [errorTitleKey, setErrorTitleKey] = React.useState<RiskMessageKey>("rules.saveErrorTitle");

  const form = useAppForm({
    defaultValues: EMPTY_EDITOR,
    validators: { onSubmit: ruleEditorSchema(translate) },
    onSubmit: async ({ value }) => {
      if (!selected) return;
      setErrorTitleKey("rules.saveErrorTitle");
      await update.run({
        ruleId: selected.id,
        action: value.action,
        scoreContribution: parseWholeNumber(value.scoreContribution) ?? 0,
        priority: parseWholeNumber(value.priority) ?? selected.priority,
        enabled: value.enabled,
        condition: applyConditionEdits(selected.condition ?? {}, value.fields),
      });
    },
  });

  const items = query.data?.items ?? [];
  const selected = items.find((item) => item.id === selectedId) ?? null;
  const fieldKeys = selected ? editableFieldKeys(selected) : [];

  function loadIntoForm(rule: RiskRule): void {
    const values = ruleToEditorValues(rule);
    form.setFieldValue("action", values.action);
    form.setFieldValue("scoreContribution", values.scoreContribution);
    form.setFieldValue("priority", values.priority);
    form.setFieldValue("enabled", values.enabled);
    form.setFieldValue("fields", values.fields);
  }

  return {
    translate,
    items,
    isLoading: query.isPending,
    loadErrorText: query.error
      ? (resolveRiskError(query.error) ?? translate("rules.errorTitle"))
      : null,
    retry: () => {
      void query.refetch();
    },
    selected,
    fieldKeys,
    form,
    pendingRuleId: update.pendingRuleId,
    saving: update.pending && update.pendingRuleId === selectedId,
    errorText: update.error ? resolveRiskError(update.error) : null,
    errorTitleKey,
    selectRule: (rule: RiskRule) => {
      update.resetError();
      setSelectedId(rule.id);
      loadIntoForm(rule);
    },
    clearSelection: () => {
      update.resetError();
      setSelectedId(null);
    },
    toggleRule: async (rule: RiskRule): Promise<void> => {
      setErrorTitleKey("rules.toggleErrorTitle");
      await update.run({ ruleId: rule.id, enabled: !rule.enabled });
    },
  };
}

export type RiskRulesViewProps = ReturnType<typeof useRiskRules>;
