import type * as React from "react";
import { View } from "react-native";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import {
  EmptyState,
  LoadingBlock,
  LoadError,
  SectionHeading,
} from "@/features/admin-users/components/admin-ui";
import { useAdminNativeT } from "@/features/admin-users/use-admin-native-t";
import { usePlatformI18n } from "@/lib/i18n";
import { formatOverviewAmount, formatOverviewTime, prettyAction, shortId } from "../model";
import { useAuditLogsQuery } from "../queries";

export function AuditSection(): React.JSX.Element {
  const t = useAdminNativeT();
  const { locale } = usePlatformI18n();
  const query = useAuditLogsQuery();
  const items = query.data?.items ?? [];

  return (
    <View className="gap-4">
      <SectionHeading title={t("audit.title")} description={t("audit.description")} />
      <Button
        size="sm"
        variant="outline"
        className="self-start"
        disabled={query.isFetching}
        isLoading={query.isFetching}
        onPress={() => void query.refetch()}
      >
        {t("audit.retry")}
      </Button>
      {query.isPending ? <LoadingBlock label={t("audit.loading")} /> : null}
      {query.error ? (
        <LoadError
          title={t("audit.errorTitle")}
          message={t("audit.errorDescription")}
          retryLabel={t("audit.retry")}
          pending={query.isFetching}
          onRetry={() => void query.refetch()}
        />
      ) : null}
      {!query.isPending && !query.error && items.length === 0 ? (
        <EmptyState title={t("audit.emptyTitle")} description={t("audit.emptyDescription")} />
      ) : null}
      {items.map((entry) => (
        <View key={entry.id} className="gap-1 rounded-xl border border-border bg-card p-3">
          <View className="flex-row flex-wrap items-center gap-2">
            <Text className="flex-1 font-medium">{prettyAction(entry.action)}</Text>
            <Badge variant="outline">{entry.entityType}</Badge>
          </View>
          <Text className="text-xs text-muted-foreground">
            {t("audit.entity")}: {shortId(entry.entityId ?? entry.id)} · {t("audit.actor")}:{" "}
            {entry.actorUserId ? shortId(entry.actorUserId) : t("audit.systemActor")}
          </Text>
          {entry.currency && entry.amountMinor !== null ? (
            <Text className="text-sm font-medium">
              {t("audit.amount")}: {formatOverviewAmount(entry.amountMinor, entry.currency, locale)}
            </Text>
          ) : null}
          <Text className="text-xs text-muted-foreground">
            {formatOverviewTime(entry.createdAt, locale)}
          </Text>
        </View>
      ))}
    </View>
  );
}
