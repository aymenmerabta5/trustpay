import type * as React from "react";
import { View } from "react-native";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import { EmptyState, LoadingBlock } from "@/features/admin-users/components/admin-ui";
import type { useTranslations } from "@/lib/i18n";
import { actorKey, formatDisputeDate } from "../model";
import type { useAdminDisputes } from "../use-admin-disputes";

type Translate = ReturnType<typeof useTranslations<"disputes">>;
type SelectedDispute = ReturnType<typeof useAdminDisputes>["selected"];

/** Append-only dispute timeline with retry and safe evidence opening. */
export function AdminDisputeTimeline({
  selected,
  locale,
  t,
}: {
  selected: SelectedDispute;
  locale: string;
  t: Translate;
}): React.JSX.Element {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("detail.timelineTitle")}</CardTitle>
      </CardHeader>
      <CardContent className="gap-2">
        {selected.eventsError ? (
          <Alert accessibilityRole="alert" variant="destructive" className="gap-2">
            <AlertDescription>{selected.eventsError}</AlertDescription>
            <Button
              size="sm"
              variant="outline"
              className="self-start"
              onPress={selected.eventsRetry}
            >
              {t("common.retry")}
            </Button>
          </Alert>
        ) : null}
        {selected.eventsLoading ? (
          <LoadingBlock label={t("common.loading")} />
        ) : selected.events.length === 0 ? (
          <EmptyState title={t("detail.timelineEmpty")} />
        ) : (
          selected.events.map((event) => {
            const actor = actorKey(event.actorKind);
            return (
              <View key={event.id} className="gap-1 rounded-md border border-border px-3 py-2">
                <View className="flex-row flex-wrap items-center gap-2">
                  <Badge variant="outline">{actor ? t(actor) : event.actorKind}</Badge>
                  <Text className="text-xs text-muted-foreground">
                    {formatDisputeDate(event.createdAt, locale)}
                  </Text>
                </View>
                <Text className="text-sm">{event.body}</Text>
                {event.evidenceUrl ? (
                  <Button
                    size="sm"
                    variant="link"
                    className="min-h-11 self-start px-0"
                    onPress={() => selected.openEvidence(event.evidenceUrl ?? "")}
                  >
                    {t("detail.evidenceLink")}
                  </Button>
                ) : null}
              </View>
            );
          })
        )}
      </CardContent>
    </Card>
  );
}
