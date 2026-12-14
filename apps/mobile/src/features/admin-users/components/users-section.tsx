import * as React from "react";
import { View } from "react-native";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Text } from "@/components/ui/text";
import { useTranslations } from "@/lib/i18n";
import { adminErrorKey, ADMIN_USERS_PAGE_SIZE } from "../model";
import { useAdminUsers } from "../queries";
import { useAdminCreateForm, useAdminFilters } from "../use-admin-forms";
import { useAdminOperations } from "../use-admin-operations";
import { EmptyState, InlineError, LoadError, LoadingBlock } from "./admin-ui";
import { AdminCreateCard } from "./create-card";
import { AdminUserRow } from "./user-row";

export function AdminUsersSection({ isAdmin }: { isAdmin: boolean }): React.JSX.Element {
  const t = useTranslations("adminUsers");
  const [createOpen, setCreateOpen] = React.useState(false);
  const filters = useAdminFilters();
  const users = useAdminUsers(filters.filters, isAdmin);
  const operations = useAdminOperations();
  const create = useAdminCreateForm(operations, () => setCreateOpen(false));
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

      {operations.error ? (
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

      <Card>
        <CardHeader>
          <CardTitle>{t("filters.label")}</CardTitle>
        </CardHeader>
        <CardContent className="gap-3">
          <filters.form.Field
            name="search"
            validators={{
              onChange: ({ value }) =>
                value.trim().length > 120 ? t("validation.searchTooLong") : undefined,
            }}
          >
            {(field) => (
              <View className="gap-1.5">
                <Input
                  value={field.state.value}
                  onChangeText={field.handleChange}
                  onBlur={field.handleBlur}
                  placeholder={t("filters.placeholder")}
                  accessibilityLabel={t("filters.label")}
                  autoCapitalize="none"
                  autoComplete="off"
                  returnKeyType="search"
                  onSubmitEditing={filters.apply}
                />
                {field.state.meta.errors.length > 0 ? (
                  <Text accessibilityRole="alert" className="text-xs text-destructive">
                    {t("validation.searchTooLong")}
                  </Text>
                ) : null}
              </View>
            )}
          </filters.form.Field>
          <View className="flex-row flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" onPress={filters.apply}>
              {t("filters.search")}
            </Button>
            {filters.search ? (
              <Button size="sm" variant="ghost" onPress={filters.clear}>
                {t("filters.clear")}
              </Button>
            ) : null}
            <Text accessibilityLiveRegion="polite" className="text-xs text-muted-foreground">
              {users.isFetching && !users.isPending ? t("filters.updating") : ""}
            </Text>
          </View>
        </CardContent>
      </Card>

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
