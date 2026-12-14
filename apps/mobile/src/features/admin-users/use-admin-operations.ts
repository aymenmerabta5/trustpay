import { useState } from "react";
import { useTranslations } from "@/lib/i18n";
import { useAdminMutations } from "./mutations";
import { adminErrorKey, type AdminCreateValues, type AdminRole, type AdminUser } from "./model";

type AdminOperationErrorKey =
  | ReturnType<typeof adminErrorKey>
  | "errors.createFailed"
  | "errors.requestFailed";

export function useAdminOperations() {
  const t = useTranslations("adminUsers");
  const mutations = useAdminMutations();
  const [errorKey, setErrorKey] = useState<AdminOperationErrorKey>(null);

  async function run(
    operation: () => Promise<unknown>,
    fallback: "errors.createFailed" | "errors.requestFailed",
  ): Promise<boolean> {
    setErrorKey(null);
    try {
      await operation();
      return true;
    } catch (cause) {
      setErrorKey(adminErrorKey(cause) ?? fallback);
      return false;
    }
  }

  return {
    error: errorKey ? t(errorKey) : null,
    dismissError: () => setErrorKey(null),
    pending:
      mutations.createUser.isPending ||
      mutations.changeRole.isPending ||
      mutations.setBanned.isPending,
    createPending: mutations.createUser.isPending,
    rolePendingId: mutations.changeRole.isPending
      ? (mutations.changeRole.variables?.userId ?? null)
      : null,
    banPendingId: mutations.setBanned.isPending
      ? (mutations.setBanned.variables?.userId ?? null)
      : null,
    create: (value: AdminCreateValues) =>
      run(
        () =>
          mutations.createUser.mutateAsync({
            ...value,
            name: value.name.trim(),
            email: value.email.trim(),
          }),
        "errors.createFailed",
      ),
    changeRole: (user: AdminUser, role: AdminRole) =>
      run(
        () => mutations.changeRole.mutateAsync({ userId: user.id, role }),
        "errors.requestFailed",
      ),
    toggleBan: (user: AdminUser) =>
      run(
        () =>
          mutations.setBanned.mutateAsync({
            userId: user.id,
            banned: !user.banned,
            reason: user.banned ? undefined : t("native.suspensionReason"),
          }),
        "errors.requestFailed",
      ),
  };
}

export type AdminOperations = ReturnType<typeof useAdminOperations>;
