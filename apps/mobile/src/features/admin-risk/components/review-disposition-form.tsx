import type * as React from "react";
import { Pressable, View } from "react-native";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { NativeFormField } from "@/components/form-fields/native-field";
import { OptionChips } from "@/features/admin-users/components/option-chips";
import { cn } from "@/lib/utils";
import { dispositionKey } from "../model";
import type { AnalystDisposition } from "../types";
import type { QueueReviewModel } from "../use-queue-review";

const DISPOSITIONS: readonly AnalystDisposition[] = ["confirmed_fraud", "legitimate", "escalated"];

function SimulatedToggle({
  checked,
  disabled,
  label,
  description,
  onToggle,
}: {
  checked: boolean;
  disabled: boolean;
  label: string;
  description: string;
  onToggle: () => void;
}): React.JSX.Element {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked, disabled }}
      disabled={disabled}
      onPress={onToggle}
      className={cn("min-h-11 gap-1", disabled && "opacity-50")}
    >
      <View className="flex-row items-center gap-3">
        <View
          className={cn(
            "size-5 items-center justify-center rounded border border-input",
            checked && "border-primary bg-primary",
          )}
        >
          {checked ? <Text className="text-xs text-primary-foreground">✓</Text> : null}
        </View>
        <Text className="flex-1 text-sm text-foreground">{label}</Text>
      </View>
      <Text className="ps-8 text-xs text-muted-foreground">{description}</Text>
    </Pressable>
  );
}

/** Disposition form: outcome chips, reason codes, note and the simulated flag. */
export function ReviewDispositionForm({ model }: { model: QueueReviewModel }): React.JSX.Element {
  const { t, form, selected, busy } = model;
  return (
    <View className="gap-4">
      <form.Field name="disposition">
        {(field) => (
          <OptionChips
            label={t("queue.dispositionLabel")}
            options={DISPOSITIONS.map((value) => ({
              value,
              label: t(dispositionKey(value)),
            }))}
            value={field.state.value}
            disabled={busy}
            onChange={field.handleChange}
          />
        )}
      </form.Field>
      <form.Field name="reasonCodes">
        {(field) => (
          <NativeFormField
            label={t("queue.reasonCodesLabel")}
            placeholder={t("queue.reasonCodesPlaceholder")}
            value={field.state.value}
            onChange={field.handleChange}
            onBlur={field.handleBlur}
            errors={field.state.meta.errors}
            disabled={busy}
            maxLength={300}
            autoCapitalize="none"
          />
        )}
      </form.Field>
      <form.Field name="notes">
        {(field) => (
          <NativeFormField
            label={t("queue.notesLabel")}
            placeholder={t("queue.notesPlaceholder")}
            value={field.state.value}
            onChange={field.handleChange}
            onBlur={field.handleBlur}
            errors={field.state.meta.errors}
            disabled={busy}
            maxLength={2000}
            multiline
            numberOfLines={3}
          />
        )}
      </form.Field>
      <form.Field name="simulated">
        {(field) => (
          <SimulatedToggle
            checked={field.state.value}
            disabled={busy}
            label={t("queue.simulatedLabel")}
            description={t("queue.simulatedHint")}
            onToggle={() => field.handleChange(!field.state.value)}
          />
        )}
      </form.Field>
      <Button
        disabled={busy || !selected || selected.status !== "in_review"}
        isLoading={busy && selected?.status === "in_review"}
        onPress={() => void form.handleSubmit()}
      >
        {t("queue.decide")}
      </Button>
    </View>
  );
}
