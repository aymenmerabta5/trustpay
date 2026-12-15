import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type * as React from "react";
import { auth } from "@repo/auth";
import { hasSafetyPermission } from "@repo/services/safety";
import { RiskControlScreen } from "@/features/risk-control";

/**
 * Staff Mission Control route (plan §4.2). It lives outside `/admin` so
 * analysts and auditors can reach it; `agent:read` is the same permission the
 * SSE feed and the control procedures require. The screen owns every UI
 * concern.
 */
export default async function RiskPage(): Promise<React.JSX.Element> {
  const session = await auth.api.getSession({ headers: await headers() });
  const role = session?.user?.role ?? null;
  if (!session?.user || session.user.banned === true || !hasSafetyPermission(role, "agent:read")) {
    redirect("/");
  }
  return <RiskControlScreen role={role} />;
}
