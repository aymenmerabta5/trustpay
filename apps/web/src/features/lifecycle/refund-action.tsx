"use client";

import type * as React from "react";
import { RefundActionView } from "./components/refund-action-view";
import { useRefundRequest, type RefundTarget } from "./use-refund";

/**
 * "Request a refund" action for a completed payment (buyer side).
 * Feature-root container composing the refund workflow hook with the pure
 * dialog view; rendered on transaction detail via the wallet page wiring.
 */
export function RefundAction({
  target,
  label,
}: {
  target: RefundTarget;
  label?: string;
}): React.JSX.Element {
  return <RefundActionView model={useRefundRequest(target)} {...(label ? { label } : {})} />;
}
