import type * as React from "react";
import { View } from "react-native";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Text } from "@/components/ui/text";
import { LoadingBlock, SectionHeading } from "@/features/admin-users/components/admin-ui";
import type { useAdminDisputes } from "../use-admin-disputes";
import { AdminDisputeSummaryCard } from "./admin-dispute-summary-card";
import { AdminDisputeTimeline } from "./admin-dispute-timeline";
import { AdminQueueCard } from "./admin-queue-card";
import { AdminResolveCard } from "./admin-resolve-card";

/** Admin dispute desk: queue, selected snapshot, timeline and resolution. */
export function AdminDisputesSection({
  model,
}: {
  model: ReturnType<typeof useAdminDisputes>;
}): React.JSX.Element {
  const { t, locale, queue, selected, form, flow } = model;
  const item = selected.item;
  return (
    <View className="gap-4">
      <SectionHeading title={t("admin.title")} description={t("admin.description")} />

      {flow.displayedError ? (
        <Alert accessibilityRole="alert" variant="destructive" className="gap-2">
          <AlertTitle>{t("errors.generic")}</AlertTitle>
          <AlertDescription>{flow.displayedError}</AlertDescription>
        </Alert>
      ) : null}

      <AdminQueueCard queue={queue} locale={locale} t={t} />

      {!item ? (
        selected.loading ? (
          <LoadingBlock label={t("common.loading")} />
        ) : selected.error ? (
          <Alert accessibilityRole="alert" variant="destructive">
            <AlertTitle>{t("detail.unavailableTitle")}</AlertTitle>
            <AlertDescription>{selected.error}</AlertDescription>
          </Alert>
        ) : (
          <Text className="text-sm text-muted-foreground">{t("admin.selectHint")}</Text>
        )
      ) : (
        <>
          <AdminDisputeSummaryCard
            item={item}
            locale={locale}
            t={t}
            canEscalate={selected.canEscalate}
            pending={flow.pending}
            onEscalate={flow.escalateSelected}
          />
          <AdminDisputeTimeline selected={selected} locale={locale} t={t} />
          {selected.canResolve ? <AdminResolveCard form={form} flow={flow} /> : null}
        </>
      )}
    </View>
  );
}
