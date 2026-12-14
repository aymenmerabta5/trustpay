import type * as React from "react";
import { View } from "react-native";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import { EmptyState } from "@/features/admin-users/components/admin-ui";
import { decisionKey, decisionOf, formatLabDate } from "../model";
import type { LabRunEvent } from "../types";
import type { AttackLabModel } from "../use-attack-lab";

type T = AttackLabModel["t"];

export function StepTimeline({
  events,
  pending,
  locale,
  t,
}: {
  events: readonly LabRunEvent[];
  pending: boolean;
  locale: string;
  t: T;
}): React.JSX.Element {
  const steps = events.filter((event) => event.kind === "step");
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("lab.timelineTitle")}</CardTitle>
        <CardDescription>{t("lab.timelineDescription")}</CardDescription>
      </CardHeader>
      <CardContent className="gap-2">
        {steps.length === 0 ? (
          <EmptyState title={t("lab.noStepsTitle")} description={t("lab.noStepsDescription")} />
        ) : (
          steps.map((event, index) => {
            const decision = decisionOf(event);
            const isLatest = pending && index === steps.length - 1;
            return (
              <View
                key={event.id}
                className={
                  isLatest
                    ? "gap-1 rounded-md border border-border bg-muted px-3 py-2"
                    : "gap-1 rounded-md border border-border px-3 py-2"
                }
              >
                <View className="flex-row flex-wrap items-center gap-2">
                  <Text className="text-xs text-muted-foreground">
                    #
                    {typeof event.meta["stepIndex"] === "number"
                      ? event.meta["stepIndex"]
                      : index + 1}
                  </Text>
                  {decision ? (
                    <Badge
                      variant={
                        decision === "blocked"
                          ? "destructive"
                          : decision === "held"
                            ? "outline"
                            : decision === "challenged"
                              ? "secondary"
                              : "default"
                      }
                    >
                      {t(decisionKey(decision))}
                    </Badge>
                  ) : null}
                  <Text className="text-xs text-muted-foreground">
                    {formatLabDate(event.createdAt, locale)}
                  </Text>
                </View>
                <Text className="text-sm">{event.message}</Text>
              </View>
            );
          })
        )}
      </CardContent>
    </Card>
  );
}
