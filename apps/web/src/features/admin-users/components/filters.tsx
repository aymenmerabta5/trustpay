"use client";

import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form";
import type { useAdminUserFilters } from "../use-admin-user-filters";
import type { AdminUsersTranslate } from "../translations";

export type AdminUserFiltersProps = ReturnType<typeof useAdminUserFilters>;

export function AdminUserFilters({
  isFetching,
  form,
  translate,
  hasActiveFilters,
  clear,
}: AdminUserFiltersProps): React.JSX.Element {
  const roleOptions = [
    { value: "", label: translate("filters.allRoles") },
    { value: "user", label: translate("roles.user") },
    { value: "admin", label: translate("roles.admin") },
  ];
  const statusOptions = [
    { value: "", label: translate("filters.allStatuses") },
    { value: "active", label: translate("status.active") },
    { value: "suspended", label: translate("status.suspended") },
  ];
  const riskOptions = [
    { value: "", label: translate("filters.allRiskLevels") },
    { value: "normal", label: translate("risk.normal") },
    { value: "low_suspicion", label: translate("risk.lowSuspicion") },
    { value: "high_suspicion", label: translate("risk.highSuspicion") },
  ];
  return (
    <form.AppForm>
      <Form form={form} className="w-full">
        <div className="grid grid-cols-1 gap-x-4 gap-y-5 sm:grid-cols-2 lg:grid-cols-4">
          <form.AppField name="search">
            {(field) => (
              <field.TextField
                type="search"
                label={translate("filters.label")}
                description={translate("filters.description")}
                placeholder={translate("filters.placeholder")}
                autoComplete="off"
              />
            )}
          </form.AppField>
          <form.AppField name="role">
            {(field) => <field.SelectField label={translate("table.role")} options={roleOptions} />}
          </form.AppField>
          <form.AppField name="status">
            {(field) => (
              <field.SelectField label={translate("table.status")} options={statusOptions} />
            )}
          </form.AppField>
          <form.AppField name="riskLevel">
            {(field) => <field.SelectField label={translate("table.risk")} options={riskOptions} />}
          </form.AppField>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <form.SubmitButton variant="outline" pendingLabel={translate("filters.searching")}>
            {translate("filters.search")}
          </form.SubmitButton>
          {hasActiveFilters ? (
            <Button type="button" variant="ghost" onClick={clear}>
              {translate("filters.clear")}
            </Button>
          ) : null}
          <span className="sr-only" role="status" aria-live="polite">
            {isFetching ? translate("filters.updating") : ""}
          </span>
        </div>
      </Form>
    </form.AppForm>
  );
}

export interface AdminUsersPaginationProps {
  translate: AdminUsersTranslate;
  page: number;
  totalPages: number;
  hasMore: boolean;
  isFetching: boolean;
  onPrevious(): void;
  onNext(): void;
}

export function AdminUsersPagination({
  page,
  totalPages,
  hasMore,
  isFetching,
  onPrevious,
  onNext,
  translate,
}: AdminUsersPaginationProps): React.JSX.Element {
  const canGoNext = page < totalPages || hasMore;
  return (
    <nav
      className="flex flex-wrap items-center justify-between gap-4"
      aria-label={translate("pagination.label")}
    >
      <p className="text-xs text-muted-foreground">
        {translate("pagination.position", { page, totalPages })}
      </p>
      <div className="flex items-center gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={page <= 1 || isFetching}
          onClick={onPrevious}
        >
          {translate("pagination.previous")}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={!canGoNext || isFetching}
          onClick={onNext}
        >
          {translate("pagination.next")}
        </Button>
      </div>
    </nav>
  );
}
