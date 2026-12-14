import { useState } from "react";
import { useAdminNativeT } from "@/features/admin-users/use-admin-native-t";
import { useSetAccountLockedMutation } from "./mutations";
import { riskErrorMessage } from "./queries";

export function useAccountLock() {
  const t = useAdminNativeT();
  const mutation = useSetAccountLockedMutation();
  const [userId, setUserId] = useState("");
  const [reason, setReason] = useState("");
  const [userIdError, setUserIdError] = useState<string | null>(null);
  const [lastLocked, setLastLocked] = useState<boolean | null>(null);

  async function submit(locked: boolean): Promise<void> {
    const trimmed = userId.trim();
    if (!trimmed) {
      setUserIdError(t("fraud.userIdRequired"));
      return;
    }
    setUserIdError(null);
    try {
      await mutation.mutateAsync({
        userId: trimmed,
        locked,
        ...(reason.trim() ? { reason: reason.trim() } : {}),
      });
      setLastLocked(locked);
      setUserId("");
      setReason("");
    } catch {
      /* The mutation error is rendered by the lock panel. */
    }
  }

  return {
    t,
    userId,
    setUserId: (value: string) => {
      setUserId(value);
      if (userIdError) setUserIdError(null);
    },
    reason,
    setReason,
    userIdError,
    pending: mutation.isPending,
    errorText: riskErrorMessage(mutation.error, t("fraud.errorTitle")),
    lastLocked,
    lock: () => submit(true),
    unlock: () => submit(false),
  };
}

export type AccountLockModel = ReturnType<typeof useAccountLock>;
