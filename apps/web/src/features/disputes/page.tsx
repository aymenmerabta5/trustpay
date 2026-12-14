"use client";

import type * as React from "react";
import { AdminDisputesWorkspace } from "./components/admin-disputes-workspace";
import { DisputeDetailWorkspace } from "./components/dispute-detail-workspace";
import { DisputesWorkspace } from "./components/disputes-workspace";
import { useAdminDisputes } from "./use-admin-disputes";
import { useDisputeDetail } from "./use-dispute-detail";
import { useDisputesPage } from "./use-disputes";

export function DisputesPage(): React.JSX.Element {
  return <DisputesWorkspace ws={useDisputesPage()} />;
}

export function DisputeDetailPage({ disputeId }: { disputeId: string }): React.JSX.Element {
  return <DisputeDetailWorkspace ws={useDisputeDetail(disputeId)} />;
}

export function AdminDisputesPage(): React.JSX.Element {
  return <AdminDisputesWorkspace ws={useAdminDisputes()} />;
}
