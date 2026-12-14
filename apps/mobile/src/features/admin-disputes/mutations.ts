import { useMutation } from "@tanstack/react-query";
import { orpc } from "@/lib/orpc";
import { useInvalidateAdminDisputes } from "./queries";

export function useEscalateAdminDispute() {
  const invalidate = useInvalidateAdminDisputes();
  return useMutation(
    orpc.payments.disputes.escalateDispute.mutationOptions({ onSuccess: () => invalidate() }),
  );
}

export function useResolveAdminDispute() {
  const invalidate = useInvalidateAdminDisputes();
  return useMutation(
    orpc.payments.disputes.resolveDispute.mutationOptions({ onSuccess: () => invalidate() }),
  );
}
