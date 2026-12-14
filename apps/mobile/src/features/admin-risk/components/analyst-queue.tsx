import type * as React from "react";
import { View } from "react-native";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, LoadError, LoadingBlock } from "@/features/admin-users/components/admin-ui";
import type { AdminNativeTranslate } from "@/features/admin-users/messages";
import type { AnalystQueueItem, AnalystQueueStatus } from "../types";
import { AnalystQueueRow } from "./analyst-queue-row";
import { AnalystStatusFilter } from "./analyst-status-filter";

export function AnalystQueue({
  t,
  locale,
  items,
  selectedId,
  status,
  isLoading,
  errorText,
  onStatusChange,
  onSelect,
  onRetry,
}: {
  t: AdminNativeTranslate;
  locale: string;
  items: readonly AnalystQueueItem[];
  selectedId: string | null;
  status: AnalystQueueStatus | null;
  isLoading: boolean;
  errorText: string | null;
  onStatusChange: (status: AnalystQueueStatus | null) => void;
  onSelect: (item: AnalystQueueItem) => void;
  onRetry: () => void;
}): React.JSX.Element {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("analystQueue.queueTitle")}</CardTitle>
        <CardDescription>{t("analystQueue.queueDescription")}</CardDescription>
      </CardHeader>
      <CardContent className="gap-3">
        <AnalystStatusFilter t={t} status={status} onStatusChange={onStatusChange} />

        {errorText ? (
          <LoadError
            title={t("analystQueue.errorTitle")}
            message={errorText}
            retryLabel={t("common.retry")}
            onRetry={onRetry}
          />
        ) : null}
        {isLoading ? <LoadingBlock label={t("common.loading")} /> : null}
        {!isLoading && !errorText && items.length === 0 ? (
          <EmptyState title={t("analystQueue.empty")} />
        ) : null}
        {items.length > 0 ? (
          <View className="gap-2">
            {items.map((item) => (
              <AnalystQueueRow
                key={item.id}
                item={item}
                locale={locale}
                t={t}
                selected={item.id === selectedId}
                onPress={() => onSelect(item)}
              />
            ))}
          </View>
        ) : null}
      </CardContent>
    </Card>
  );
}
