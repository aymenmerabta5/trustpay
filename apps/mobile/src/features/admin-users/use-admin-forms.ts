import { useState } from "react";
import { useForm, useStore } from "@tanstack/react-form";
import { useTranslations } from "@/lib/i18n";
import { ADMIN_SEARCH_MAX_LENGTH, canCreateAdminUser, type AdminCreateValues } from "./model";
import { DEFAULT_ADMIN_USERS_FILTERS, type AdminUsersFilters } from "./queries";
import type { AdminOperations } from "./use-admin-operations";

export function useAdminFilters() {
  const t = useTranslations("adminUsers");
  const [filters, setFilters] = useState<AdminUsersFilters>(DEFAULT_ADMIN_USERS_FILTERS);
  const form = useForm({
    defaultValues: { search: "" },
    validators: {
      onSubmit: ({ value }) =>
        value.search.trim().length > ADMIN_SEARCH_MAX_LENGTH
          ? t("validation.searchTooLong")
          : undefined,
    },
    onSubmit: ({ value }) => {
      setFilters({ search: value.search.trim(), page: 1 });
    },
  });
  const search = useStore(form.store, (state) => state.values.search);
  return {
    form,
    filters,
    search,
    apply: () => {
      void form.handleSubmit();
    },
    clear: () => {
      form.setFieldValue("search", "");
      setFilters(DEFAULT_ADMIN_USERS_FILTERS);
    },
    previousPage: () =>
      setFilters((current) => ({ ...current, page: Math.max(1, current.page - 1) })),
    nextPage: (totalPages: number) =>
      setFilters((current) => ({ ...current, page: Math.min(totalPages, current.page + 1) })),
    goToPage: (page: number) => setFilters((current) => ({ ...current, page: Math.max(1, page) })),
  };
}

export function useAdminCreateForm(operations: AdminOperations, onCreated?: () => void) {
  const t = useTranslations("adminUsers");
  const form = useForm({
    defaultValues: { name: "", email: "", password: "", role: "user" } as AdminCreateValues,
    onSubmit: async ({ value }) => {
      if (!canCreateAdminUser(value)) return;
      if (await operations.create(value)) {
        form.reset({ name: "", email: "", password: "", role: value.role });
        onCreated?.();
      }
    },
  });
  return {
    form,
    validateName: (value: string): string | undefined => {
      if (!value.trim()) return t("validation.nameRequired");
      if (value.trim().length > 80) return t("validation.nameTooLong");
      return undefined;
    },
    validateEmail: (value: string): string | undefined =>
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim()) ? undefined : t("validation.emailInvalid"),
    validatePassword: (value: string): string | undefined => {
      if (value.length < 8) return t("validation.passwordTooShort");
      if (value.length > 128) return t("validation.passwordTooLong");
      return undefined;
    },
  };
}
