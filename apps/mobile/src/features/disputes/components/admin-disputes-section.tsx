"use client";

import type * as React from "react";
import { Text, View } from "react-native";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import type { useAdminDisputes } from "../use-admin-disputes";
import { AdminQueue } from "./admin-queue";
import { AdminResolveForm } from "./admin-resolve-form";
import { DisputeSummary } from "./dispute-summary";
import { DisputeTimeline } from "./dispute-timeline";

export function AdminDisputesSection({
  t,
  model: admin,
}: {
  t: (key: string) => string;
  model: ReturnType<typeof useAdminDisputes>;
}): React.JSX.Element {
  const selected = admin.selected.item;

  return (
    <View className="gap-4 border-t border-border pt-4">
      <Text accessibilityRole="header" className="text-xl font-semibold">
        {t("admin.title")}
      </Text>
      <Text className="text-sm text-muted-foreground">{t("admin.description")}</Text>

      {admin.flow.displayedError ? (
        <Alert variant="destructive">
          <AlertTitle>{t("errors.generic")}</AlertTitle>
          <AlertDescription>{admin.flow.displayedError}</AlertDescription>
        </Alert>
      ) : null}

      <AdminQueue queue={admin.queue} t={t} />

      {selected ? (
        <>
          <DisputeSummary
            dispute={selected}
            showOpener
            canEscalate={admin.selected.canEscalate}
            pending={admin.flow.pending}
            onEscalate={admin.flow.escalateSelected}
            t={t}
          />
          <DisputeTimeline
            timeline={{
              items: admin.selected.events,
              loading: admin.selected.loading,
              error: null,
              retry: admin.selected.retry,
              openEvidence: admin.selected.openEvidence,
            }}
            t={t}
          />
          {admin.selected.canResolve ? (
            <AdminResolveForm form={admin.form} flow={admin.flow} t={t} />
          ) : null}
        </>
      ) : (
        <Text className="text-sm text-muted-foreground">{t("admin.selectHint")}</Text>
      )}
    </View>
  );
}
