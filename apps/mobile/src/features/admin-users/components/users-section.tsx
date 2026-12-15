import * as React from "react";
import { View } from "react-native";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { useTranslations } from "@/lib/i18n";
import { adminErrorKey, ADMIN_USERS_PAGE_SIZE } from "../model";
import type { UsersWorkspaceModel } from "../use-users-workspace";
import { EmptyState, InlineError, LoadError, LoadingBlock } from "./admin-ui";
import { AdminCreateCard } from "./create-card";
import { AdminUserRow } from "./user-row";
import { UsersFiltersCard } from "./users-filters-card";

export function UsersSection({
  createOpen,
  setCreateOpen,
  filters,
  users,
  operations,
  create,
}: UsersWorkspaceModel): React.JSX.Element {
  const t = useTranslations("adminUsers");
  const total = users.data?.total;
  const totalPages = Math.max(1, Math.ceil((total ?? 0) / ADMIN_USERS_PAGE_SIZE));
  const items = users.data?.users ?? [];
  const loadErrorKey = adminErrorKey(users.error) ?? "errors.requestFailed";

  return (
    <View className="gap-4">
      <View className="flex-row flex-wrap items-center justify-between gap-2">
        <View className="flex-1 gap-1">
          <Text accessibilityRole="header" className="text-xl font-bold">
            {t("list.title")}
          </Text>
          <Text className="text-sm text-muted-foreground">{t("list.description")}</Text>
          {total !== undefined ? (
            <Text className="text-xs text-muted-foreground">
              {t(total === 1 ? "counts.accountOne" : "counts.accountMany", { count: total })}
            </Text>
          ) : null}
        </View>
        <Button
          size="sm"
          variant={createOpen ? "outline" : "default"}
          onPress={() => setCreateOpen((open) => !open)}
        >
          {createOpen ? t("create.back") : t("list.create")}
        </Button>
      </View>

      {operations.error && !createOpen ? (
        <InlineError
          message={operations.error}
          dismissLabel={t("list.dismiss")}
          onDismiss={operations.dismissError}
        />
      ) : null}

      {createOpen ? (
        <AdminCreateCard
          create={create}
          operations={operations}
          onClose={() => setCreateOpen(false)}
        />
      ) : null}

      <UsersFiltersCard filters={filters} searching={users.isFetching && !users.isPending} />

      {users.error ? (
        <LoadError
          title={t("list.loadErrorTitle")}
          message={t(loadErrorKey)}
          retryLabel={t("list.retry")}
          pending={users.isFetching}
          onRetry={() => void users.refetch()}
        />
      ) : null}

      {users.isPending ? <LoadingBlock label={t("table.loading")} /> : null}

      {!users.isPending && !users.error && items.length === 0 ? (
        <EmptyState
          title={t(filters.filters.search ? "list.emptySearchTitle" : "list.emptyTitle")}
          description={t(
            filters.filters.search ? "list.emptySearchDescription" : "list.emptyDescription",
          )}
          action={
            filters.filters.search ? (
              <Button size="sm" variant="outline" onPress={filters.clear}>
                {t("list.clearSearch")}
              </Button>
            ) : (
              <Button size="sm" onPress={() => setCreateOpen(true)}>
                {t("list.create")}
              </Button>
            )
          }
        />
      ) : null}

      {items.length > 0 ? (
        <View className="gap-2">
          {items.map((user) => (
            <AdminUserRow key={user.id} user={user} operations={operations} />
          ))}
        </View>
      ) : null}

      {!users.isPending && !users.error && items.length > 0 ? (
        <View
          accessibilityRole="toolbar"
          accessibilityLabel={t("pagination.label")}
          className="flex-row flex-wrap items-center justify-between gap-3"
        >
          <Text className="text-xs text-muted-foreground">
            {t("pagination.position", {
              page: filters.filters.page,
              totalPages,
            })}
          </Text>
          <View className="flex-row gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={filters.filters.page <= 1 || users.isFetching}
              onPress={filters.previousPage}
            >
              {t("pagination.previous")}
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={filters.filters.page >= totalPages || users.isFetching}
              onPress={() => filters.nextPage(totalPages)}
            >
              {t("pagination.next")}
            </Button>
          </View>
        </View>
      ) : null}
    </View>
  );
}
