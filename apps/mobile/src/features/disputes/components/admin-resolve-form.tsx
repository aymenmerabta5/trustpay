"use client";

import type * as React from "react";
import { View } from "react-native";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Text } from "@/components/ui/text";
import type { AdminDisputesFlow, AdminResolveFormValues } from "../models";

export function AdminResolveForm({
  form,
  flow,
  t,
}: {
  form: AdminResolveFormValues;
  flow: AdminDisputesFlow;
  t: (key: string) => string;
}): React.JSX.Element {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("admin.resolveTitle")}</CardTitle>
      </CardHeader>
      <CardContent className="gap-3">
        <Text className="text-sm font-medium">{t("admin.resolutionLabel")}</Text>
        <View className="flex-row flex-wrap gap-2">
          {form.resolutionOptions.map((option) => (
            <Button
              key={option.value}
              size="sm"
              variant={form.resolution === option.value ? "default" : "outline"}
              accessibilityState={{ selected: form.resolution === option.value }}
              onPress={() => form.setResolution(option.value)}
            >
              {option.label}
            </Button>
          ))}
        </View>
        {form.resolution === "split" ? (
          <>
            <Text className="text-sm font-medium">{t("admin.buyerAmountLabel")}</Text>
            <Input
              value={form.buyerAmount}
              onChangeText={form.setBuyerAmount}
              accessibilityLabel={t("admin.buyerAmountLabel")}
              keyboardType="decimal-pad"
              maxLength={24}
            />
          </>
        ) : null}
        <Text className="text-sm font-medium">{t("admin.noteLabel")}</Text>
        <Input
          value={form.resolutionNote}
          onChangeText={form.setResolutionNote}
          accessibilityLabel={t("admin.noteLabel")}
          maxLength={4000}
          multiline
          textAlignVertical="top"
          className="h-24 py-2"
        />
        <Button disabled={flow.pending} isLoading={flow.pending} onPress={flow.resolveSelected}>
          {flow.pending ? t("admin.resolving") : t("admin.resolveSubmit")}
        </Button>
      </CardContent>
    </Card>
  );
}
