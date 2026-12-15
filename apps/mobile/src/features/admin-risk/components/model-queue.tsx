import type * as React from "react";
import { View } from "react-native";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, LoadError, LoadingBlock } from "@/features/admin-users/components/admin-ui";
import type { QueueReviewModel } from "../use-queue-review";
import { QueueFilters } from "./queue-filters";
import { QueueListItem } from "./queue-list-item";

/** Analyst queue: filters, load states and the selectable flagged payments. */
export function ModelQueue({
  model,
}: {
  model: Pick<
    QueueReviewModel,
    | "t"
    | "locale"
    | "items"
    | "selected"
    | "isLoading"
    | "loadErrorText"
    | "filters"
    | "setFilters"
    | "retry"
    | "selectItem"
  >;
}): React.JSX.Element {
  const { t, locale } = model;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("queue.title")}</CardTitle>
        <CardDescription>{t("queue.description")}</CardDescription>
      </CardHeader>
      <CardContent className="gap-3">
        <QueueFilters filters={model.filters} t={t} onChange={model.setFilters} />
        {model.loadErrorText ? (
          <LoadError
            title={t("queue.errorTitle")}
            message={model.loadErrorText}
            retryLabel={t("common.retry")}
            onRetry={model.retry}
          />
        ) : null}
        {model.isLoading ? <LoadingBlock label={t("common.loading")} /> : null}
        {!model.isLoading && !model.loadErrorText && model.items.length === 0 ? (
          <EmptyState title={t("queue.empty")} />
        ) : null}
        {model.items.length > 0 ? (
          <View className="gap-2">
            {model.items.map((item) => (
              <QueueListItem
                key={item.id}
                item={item}
                selected={item.id === model.selected?.id}
                t={t}
                locale={locale}
                onSelect={() => model.selectItem(item.id)}
              />
            ))}
          </View>
        ) : null}
      </CardContent>
    </Card>
  );
}
