"use client";

import type * as React from "react";
import { Pressable, View } from "react-native";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/text";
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
          <View className="gap-2">
            <Alert variant="destructive">
              <AlertDescription>{timeline.error}</AlertDescription>
            </Alert>
            <Button variant="outline" size="sm" className="self-start" onPress={timeline.retry}>
              {t("common.retry")}
            </Button>
          </View>
        ) : timeline.loading && timeline.items.length === 0 ? (
          <>
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
          </>
        ) : timeline.items.length === 0 ? (
          <Text className="text-sm text-muted-foreground">{t("detail.timelineEmpty")}</Text>
        ) : (
          timeline.items.map((event) => (
            <View key={event.id} className="gap-1">
              <View className="flex-row flex-wrap items-center gap-2">
                <Badge variant="outline">{t(`detail.actors.${event.actorKind}`)}</Badge>
                <Text className="text-xs text-muted-foreground">
                  {new Date(event.createdAt).toLocaleString()}
                </Text>
              </View>
              <Text className="text-sm">{event.body}</Text>
              {event.evidenceUrl ? (
                <Pressable
                  accessibilityRole="link"
                  accessibilityLabel={t("detail.evidenceLink")}
                  onPress={() => {
                    if (event.evidenceUrl) timeline.openEvidence(event.evidenceUrl);
                  }}
                  className="min-h-11 flex-row items-center"
                >
                  <Text
                    className="text-sm text-primary underline"
                    style={{ writingDirection: "ltr" }}
                  >
                    {t("detail.evidenceLink")}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          ))
        )}
      </CardContent>
    </Card>
  );
}
