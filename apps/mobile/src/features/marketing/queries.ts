import { authClient } from "@/lib/auth-client";

/** Session state for the marketing header's account entry point. */
export function useMarketingAccount() {
  const { data, isPending } = authClient.useSession();
  return { signedIn: Boolean(data?.user), pending: isPending };
}
