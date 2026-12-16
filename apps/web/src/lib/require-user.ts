import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getRequestUser } from "@repo/auth";

const getCachedRequestUser = cache(async () => getRequestUser(await headers()));

/**
 * Route-entry guard for authenticated pages. The proxy only checks that a
 * session cookie exists, so each protected route still verifies the session
 * server-side and redirects to sign-in when it is missing or invalid.
 */
export async function requireRequestUser() {
  const user = await getCachedRequestUser();
  if (!user) redirect("/auth/sign-in");
  return user;
}
