import type * as React from "react";
import { View } from "react-native";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import {
  EmptyState,
  LoadingBlock,
  SectionHeading,
} from "@/features/admin-users/components/admin-ui";
import {
  actorKey,
  formatDisputeAmount,
  formatDisputeDate,
  reasonKey,
  resolutionKey,
  statusKey,
} from "../model";
import type { useAdminDisputes } from "../use-admin-disputes";
import { AdminQueueCard } from "./admin-queue-card";
import { AdminResolveCard } from "./admin-resolve-card";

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
        ) : (
          <Text className="text-sm text-muted-foreground">{t("admin.selectHint")}</Text>
        )
      ) : (
        <>
          <Card>
            <CardHeader>
              <CardTitle>{formatDisputeAmount(item.amountMinor, item.currency, locale)}</CardTitle>
              <CardDescription>{t(statusKey(item.status))}</CardDescription>
            </CardHeader>
            <CardContent className="gap-2">
              <View className="flex-row flex-wrap gap-2">
                <Badge variant="outline">{t(reasonKey(item.reasonCode))}</Badge>
                {item.resolution ? (
                  <Badge variant="secondary">{t(resolutionKey(item.resolution))}</Badge>
                ) : null}
              </View>
              <Text className="text-xs text-muted-foreground">
                {t("admin.openedBy")}: {item.openedByUserId}
              </Text>
              {item.resolutionNote ? <Text className="text-sm">{item.resolutionNote}</Text> : null}
              {selected.canEscalate ? (
                <Button variant="outline" disabled={flow.pending} onPress={flow.escalateSelected}>
                  {t("detail.escalate")}
                </Button>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{t("detail.timelineTitle")}</CardTitle>
            </CardHeader>
            <CardContent className="gap-2">
              {selected.eventsLoading ? (
                <LoadingBlock label={t("common.loading")} />
              ) : selected.events.length === 0 ? (
                <EmptyState title={t("detail.timelineEmpty")} />
              ) : (
                selected.events.map((event) => {
                  const actor = actorKey(event.actorKind);
                  return (
                    <View
                      key={event.id}
                      className="gap-1 rounded-md border border-border px-3 py-2"
                    >
                      <View className="flex-row flex-wrap items-center gap-2">
                        <Badge variant="outline">{actor ? t(actor) : event.actorKind}</Badge>
                        <Text className="text-xs text-muted-foreground">
                          {formatDisputeDate(event.createdAt, locale)}
                        </Text>
                      </View>
                      <Text className="text-sm">{event.body}</Text>
                      {event.evidenceUrl ? (
                        <Text selectable className="text-xs text-muted-foreground">
                          {event.evidenceUrl}
                        </Text>
                      ) : null}
                    </View>
                  );
                })
              )}
            </CardContent>
          </Card>

          {selected.canResolve ? <AdminResolveCard form={form} flow={flow} /> : null}
        </>
      )}
    </View>
  );
}
