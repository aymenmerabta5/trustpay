"use client";

import type * as React from "react";
import { useAdminIdentity } from "@/features/admin-users/queries";
import { DisputeDetailWorkspace } from "./components/dispute-detail-workspace";
import { DisputesWorkspace } from "./components/disputes-workspace";
import { useDisputeDetail } from "./use-dispute-detail";
import { useDisputesPage } from "./use-disputes";

export function DisputesPage(): React.JSX.Element {
  const ws = useDisputesPage();
  const { isAdmin } = useAdminIdentity();
  return <DisputesWorkspace ws={ws} isAdmin={isAdmin} />;
}

export function DisputeDetailPage({ disputeId }: { disputeId: string }): React.JSX.Element {
  return <DisputeDetailWorkspace ws={useDisputeDetail(disputeId)} />;
}
