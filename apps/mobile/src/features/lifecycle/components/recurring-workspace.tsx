"use client";

import type * as React from "react";
import { ScrollView, Text, View } from "react-native";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import type { useRecurring } from "../use-recurring";
import { RecurringForm } from "./recurring-form";
import { RecurringList } from "./recurring-list";

export function RecurringWorkspace({
  form,
  flow,
  list,
  t,
}: ReturnType<typeof useRecurring> & { t: (key: string) => string }): React.JSX.Element {
  return (
    <ScrollView className="flex-1 bg-background">
      <View className="gap-4 p-5">
        <Text className="text-2xl font-bold">{t("page.title")}</Text>
        <Text className="text-sm text-muted-foreground">{t("page.description")}</Text>

        {flow.displayedError ? (
          <Alert variant="destructive">
            <AlertTitle>{t("errors.generic")}</AlertTitle>
            <AlertDescription>{flow.displayedError}</AlertDescription>
          </Alert>
        ) : null}

        <RecurringForm form={form} pending={flow.pending} onCreate={flow.create} t={t} />
        <RecurringList list={list} pending={flow.pending} t={t} />
      </View>
    </ScrollView>
  );
}
