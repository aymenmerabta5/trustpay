"use client";

import * as React from "react";
import { useAppForm } from "@/components/ui/form";
import { useSetAccountLockedMutation } from "./mutations";
import { resolveRiskError } from "./queries";
import { accountLockSchema } from "./schema";
import { useRiskTranslations } from "./use-risk-translations";

interface AccountLockFormValues {
  userId: string;
  reason: string;
  locked: boolean;
}

const DEFAULT_VALUES: AccountLockFormValues = { userId: "", reason: "", locked: true };

/** Account lock/unlock workflow (admin procedure, audited server-side). */
export function useAccountLock() {
  const translate = useRiskTranslations();
  const mutation = useSetAccountLockedMutation();
  const [lastLocked, setLastLocked] = React.useState<boolean | null>(null);

  const form = useAppForm({
    defaultValues: DEFAULT_VALUES,
    validators: { onSubmit: accountLockSchema(translate) },
    onSubmit: async ({ value }) => {
      const reason = value.reason.trim();
      const ok = await mutation.run({
        userId: value.userId,
        locked: value.locked,
        ...(reason ? { reason } : {}),
      });
      if (ok) {
        setLastLocked(value.locked);
        form.reset();
      }
    },
  });

  async function submitLocked(locked: boolean): Promise<void> {
    form.setFieldValue("locked", locked);
    await form.handleSubmit();
  }

  return {
    translate,
    form,
    pending: mutation.pending,
    errorText: mutation.error
      ? (resolveRiskError(mutation.error) ?? translate("lock.errorTitle"))
      : null,
    lastLocked,
    lock: () => submitLocked(true),
    unlock: () => submitLocked(false),
  };
}

export type AccountLockViewProps = ReturnType<typeof useAccountLock>;
