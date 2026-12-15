"use client";
import { useAppForm } from "@/components/ui/form";
import { adminUsersFilterSchema } from "./schema";
import { useAdminUsersTranslations } from "./use-admin-users-translations";
import type {
  AdminUserRiskLevel,
  AdminUserRole,
  AdminUserStatus,
  AdminUsersFilterInput,
} from "./types";

export interface AdminUserFilterOptions {
  search: string;
  role: AdminUserRole | "";
  status: AdminUserStatus | "";
  riskLevel: AdminUserRiskLevel | "";
  hasActiveFilters: boolean;
  isFetching: boolean;
  onApply(input: AdminUsersFilterInput): void;
  onClear(): void;
}
export function useAdminUserFilters({
  search,
  role,
  status,
  riskLevel,
  hasActiveFilters,
  isFetching,
  onApply,
  onClear,
}: AdminUserFilterOptions) {
  const translate = useAdminUsersTranslations();
  const form = useAppForm({
    defaultValues: { search, role, status, riskLevel },
    validators: { onSubmit: adminUsersFilterSchema(translate) },
    onSubmit: ({ value }) => onApply(value),
  });
  function clear(): void {
    form.setFieldValue("search", "");
    form.setFieldValue("role", "");
    form.setFieldValue("status", "");
    form.setFieldValue("riskLevel", "");
    onClear();
  }
  return { form, translate, search, isFetching, hasActiveFilters, clear };
}
