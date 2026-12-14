"use client";

import type * as React from "react";
import { Text, View } from "react-native";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { DisputeTimelineView } from "../models";

export function DisputeTimeline({
  timeline,
  t,
}: {
  timeline: DisputeTimelineView;
  t: (key: string) => string;
}): React.JSX.Element {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("detail.timelineTitle")}</CardTitle>
      </CardHeader>
      <CardContent className="gap-3">
        {timeline.error ? (
          <Alert variant="destructive">
            <AlertDescription>{timeline.error}</AlertDescription>
          </Alert>
        ) : null}
        {timeline.loading && timeline.items.length === 0 ? (
          <Skeleton className="h-20 w-full" />
        ) : timeline.items.length === 0 ? (
          <Text className="text-sm text-muted-foreground">{t("detail.timelineEmpty")}</Text>
        ) : (
          timeline.items.map((event) => (
            <View key={event.id} className="gap-1">
              <Text className="text-xs text-muted-foreground">
                {`${t(`detail.actors.${event.actorKind}`)} · ${new Date(event.createdAt).toLocaleString()}`}
              </Text>
              <Text className="text-sm">{event.body}</Text>
              {event.evidenceUrl ? (
                <Text className="text-sm underline">{t("detail.evidenceLink")}</Text>
              ) : null}
            </View>
          ))
        )}
      </CardContent>
    </Card>
  );
}
