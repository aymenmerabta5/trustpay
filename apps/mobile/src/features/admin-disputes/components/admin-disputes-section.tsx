import type * as React from "react";
import { View } from "react-native";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Text } from "@/components/ui/text";
import {
  EmptyState,
  FormField,
  LoadingBlock,
  OptionChips,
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
import { useAdminDisputes } from "../use-admin-disputes";

export function AdminDisputesSection(): React.JSX.Element {
  const model = useAdminDisputes();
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

      <Card>
        <CardHeader>
          <CardTitle>{t("admin.queueTitle")}</CardTitle>
        </CardHeader>
        <CardContent className="gap-3">
          {queue.error ? (
            <View className="items-start gap-2">
              <Text accessibilityRole="alert" className="text-sm text-destructive">
                {queue.error}
              </Text>
              <Button size="sm" variant="outline" onPress={queue.retry}>
                {t("common.retry")}
              </Button>
            </View>
          ) : queue.loading && queue.items.length === 0 ? (
            <LoadingBlock label={t("common.loading")} />
          ) : queue.items.length === 0 ? (
            <EmptyState title={t("admin.empty")} />
          ) : (
            queue.items.map((dispute) => {
              const isSelected = dispute.id === queue.selectedId;
              return (
                <Button
                  key={dispute.id}
                  variant={isSelected ? "secondary" : "outline"}
                  accessibilityState={{ selected: isSelected }}
                  className="h-auto min-h-11 justify-start py-2"
                  onPress={() => queue.select(dispute.id)}
                >
                  <View className="flex-1 flex-row flex-wrap items-center gap-2">
                    <Text className="font-medium">
                      {formatDisputeAmount(dispute.amountMinor, dispute.currency, locale)}
                    </Text>
                    <Badge variant="outline">{t(statusKey(dispute.status))}</Badge>
                    <Text className="text-sm text-muted-foreground">
                      {t(reasonKey(dispute.reasonCode))}
                    </Text>
                  </View>
                </Button>
              );
            })
          )}
        </CardContent>
      </Card>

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

          {selected.canResolve ? (
            <Card>
              <CardHeader>
                <CardTitle>{t("admin.resolveTitle")}</CardTitle>
              </CardHeader>
              <CardContent className="gap-3">
                <OptionChips
                  label={t("admin.resolutionLabel")}
                  options={form.resolutionOptions}
                  value={form.resolution}
                  disabled={flow.pending}
                  onChange={form.setResolution}
                />
                {form.resolution === "split" ? (
                  <FormField label={t("admin.buyerAmountLabel")}>
                    <Input
                      value={form.buyerAmount}
                      onChangeText={form.setBuyerAmount}
                      keyboardType="decimal-pad"
                      editable={!flow.pending}
                    />
                  </FormField>
                ) : null}
                <FormField label={t("admin.noteLabel")}>
                  <Input
                    value={form.note}
                    onChangeText={form.setNote}
                    multiline
                    numberOfLines={3}
                    maxLength={4000}
                    editable={!flow.pending}
                    className="h-24 py-2"
                    textAlignVertical="top"
                  />
                </FormField>
                <Button
                  className="self-start"
                  disabled={flow.pending}
                  isLoading={flow.pending}
                  onPress={flow.resolveSelected}
                >
                  {flow.pending ? t("admin.resolving") : t("admin.resolveSubmit")}
                </Button>
              </CardContent>
            </Card>
          ) : null}
        </>
      )}
    </View>
  );
}
