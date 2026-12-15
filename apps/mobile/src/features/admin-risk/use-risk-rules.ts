import { useState } from "react";
import { useAdminNativeT } from "@/features/admin-users/use-admin-native-t";
import { parseWholeNumber, ruleToEditorValues, type RuleEditorValues } from "./model";
import { useUpdateRuleMutation } from "./mutations";
import { riskErrorMessage, useRiskRulesQuery } from "./queries";
import type { RiskDecision, RiskRule } from "./types";

const EMPTY_EDITOR: RuleEditorValues = {
  action: "hold",
  scoreContribution: "0",
  priority: "100",
  enabled: true,
  fields: {},
};

export function useRiskRules() {
  const t = useAdminNativeT();
  const query = useRiskRulesQuery();
  const update = useUpdateRuleMutation();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [values, setValues] = useState<RuleEditorValues>(EMPTY_EDITOR);
  const [saving, setSaving] = useState(false);
  const [numberError, setNumberError] = useState<string | null>(null);
  const [lastAction, setLastAction] = useState<"toggle" | "save" | null>(null);

  const items = query.data?.items ?? [];
  const selected = items.find((item) => item.id === selectedId) ?? null;
  const fieldKeys = selected ? Object.keys(values.fields) : [];

  function selectRule(rule: RiskRule): void {
    update.reset();
    setNumberError(null);
    setSelectedId(rule.id);
    setValues(ruleToEditorValues(rule));
  }

  function close(): void {
    update.reset();
    setNumberError(null);
    setSelectedId(null);
  }

  function patch(next: Partial<RuleEditorValues>): void {
    setNumberError(null);
    setValues((current) => ({ ...current, ...next }));
  }

  function setConditionField(key: string, value: string): void {
    setNumberError(null);
    setValues((current) => ({ ...current, fields: { ...current.fields, [key]: value } }));
  }

  async function toggleRule(rule: RiskRule): Promise<void> {
    setLastAction("toggle");
    await update.mutateAsync({ ruleId: rule.id, enabled: !rule.enabled }).catch(() => undefined);
  }

  async function save(): Promise<void> {
    if (!selected) return;
    const score = parseWholeNumber(values.scoreContribution);
    const priority = parseWholeNumber(values.priority);
    const fieldsValid = Object.values(values.fields).every((raw) => {
      if (raw.trim() === "") return true;
      const parsed = parseWholeNumber(raw);
      return parsed !== null && parsed >= 0;
    });
    if (score === null || score < 0 || priority === null || !fieldsValid) {
      setNumberError(t("rules.invalidNumber"));
      return;
    }
    setNumberError(null);
    setLastAction("save");
    setSaving(true);
    try {
      await update.mutateAsync({
        ruleId: selected.id,
        action: values.action,
        scoreContribution: score,
        priority,
        enabled: values.enabled,
        condition: {
          ...selected.condition,
          ...Object.fromEntries(
            Object.entries(values.fields)
              .map(([key, raw]) => [key, parseWholeNumber(raw)] as const)
              .filter(([, value]) => value !== null),
          ),
        },
      });
    } catch {
      /* The mutation error is rendered by the rule editor. */
    } finally {
      setSaving(false);
    }
  }

  return {
    t,
    items,
    isLoading: query.isPending,
    loadErrorText: riskErrorMessage(query.error, t("rules.errorTitle")),
    retry: () => {
      void query.refetch();
    },
    selected,
    fieldKeys,
    values,
    setAction: (action: RiskDecision) => patch({ action }),
    setScore: (scoreContribution: string) => patch({ scoreContribution }),
    setPriority: (priority: string) => patch({ priority }),
    setEnabled: (enabled: boolean) => patch({ enabled }),
    setConditionField,
    numberError,
    selectRule,
    close,
    toggleRule,
    save,
    pending: {
      ruleId: update.isPending ? (update.variables?.ruleId ?? null) : null,
      saving,
    },
    error: {
      save:
        lastAction === "save" ? riskErrorMessage(update.error, t("rules.saveErrorTitle")) : null,
      toggle:
        lastAction === "toggle"
          ? riskErrorMessage(update.error, t("rules.toggleErrorTitle"))
          : null,
    },
  };
}

export type RiskRulesModel = ReturnType<typeof useRiskRules>;
