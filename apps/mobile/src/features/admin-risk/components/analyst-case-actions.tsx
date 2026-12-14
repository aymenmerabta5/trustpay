import type * as React from "react";
import { View } from "react-native";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Text } from "@/components/ui/text";
import { FormField } from "@/features/admin-users/components/admin-ui";
import type { AdminNativeTranslate } from "@/features/admin-users/messages";
import {
  ANALYST_DISPOSITIONS,
  dispositionKey,
  type AnalystActionAvailability,
} from "../analyst-model";
import type { AnalystDisposition } from "../types";

export function AnalystCaseActions({
  t,
  pending,
  availability,
  notes,
  onNotesChange,
  reasonCodes,
  onReasonCodesChange,
  disposition,
  onDispositionChange,
  onClaim,
  onRelease,
  onRecordDisposition,
  onEscalate,
  onReopen,
}: {
  t: AdminNativeTranslate;
  pending: boolean;
  availability: AnalystActionAvailability;
  notes: string;
  onNotesChange: (value: string) => void;
  reasonCodes: string;
  onReasonCodesChange: (value: string) => void;
  disposition: AnalystDisposition;
  onDispositionChange: (value: AnalystDisposition) => void;
  onClaim: () => void;
  onRelease: () => void;
  onRecordDisposition: () => void;
  onEscalate: () => void;
  onReopen: () => void;
}): React.JSX.Element {
  return (
    <>
      <View className="flex-row flex-wrap gap-2">
        {availability.claim ? (
          <Button disabled={pending} onPress={onClaim}>
            {t("analystQueue.claim")}
          </Button>
        ) : null}
        {availability.release ? (
          <Button variant="outline" disabled={pending} onPress={onRelease}>
            {t("analystQueue.release")}
          </Button>
        ) : null}
        {availability.escalate ? (
          <Button variant="outline" disabled={pending} onPress={onEscalate}>
            {t("analystQueue.escalate")}
          </Button>
        ) : null}
        {availability.reopen ? (
          <Button variant="outline" disabled={pending} onPress={onReopen}>
            {t("analystQueue.reopen")}
          </Button>
        ) : null}
      </View>

      {availability.decide ? (
        <View className="gap-2">
          <Text className="text-xs font-medium uppercase text-muted-foreground">
            {t("analystQueue.dispositionLabel")}
          </Text>
          <View className="flex-row flex-wrap gap-2">
            {ANALYST_DISPOSITIONS.map((value) => (
              <Button
                key={value}
                size="sm"
                variant={disposition === value ? "default" : "outline"}
                accessibilityState={{ selected: disposition === value }}
                disabled={pending}
                onPress={() => onDispositionChange(value)}
              >
                {t(dispositionKey(value))}
              </Button>
            ))}
          </View>
          <Button variant="secondary" disabled={pending} onPress={onRecordDisposition}>
            {t("analystQueue.recordDisposition")}
          </Button>
        </View>
      ) : null}

      <FormField label={t("analystQueue.notesLabel")}>
        <Input
          accessibilityLabel={t("analystQueue.notesLabel")}
          value={notes}
          onChangeText={onNotesChange}
          placeholder={t("analystQueue.notesPlaceholder")}
          multiline
          numberOfLines={3}
          maxLength={2000}
          editable={!pending}
          className="h-24 py-2"
          textAlignVertical="top"
        />
      </FormField>

      <FormField label={t("analystQueue.reasonCodesInput")}>
        <Input
          accessibilityLabel={t("analystQueue.reasonCodesInput")}
          value={reasonCodes}
          onChangeText={onReasonCodesChange}
          placeholder={t("analystQueue.reasonCodesPlaceholder")}
          autoCapitalize="characters"
          maxLength={400}
          editable={!pending}
        />
      </FormField>
    </>
  );
}
