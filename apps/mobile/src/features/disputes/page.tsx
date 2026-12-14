"use client";

import type * as React from "react";
import { DisputeDetailWorkspace } from "./components/dispute-detail-workspace";
import { DisputesWorkspace } from "./components/disputes-workspace";
import { useDisputeDetail } from "./use-dispute-detail";
import { useDisputesPage } from "./use-disputes";

export function DisputesPage(): React.JSX.Element {
  return <DisputesWorkspace ws={useDisputesPage()} />;
}

export function DisputeDetailPage({ disputeId }: { disputeId: string }): React.JSX.Element {
  return <DisputeDetailWorkspace ws={useDisputeDetail(disputeId)} />;
}
