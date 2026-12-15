"use client";

import type * as React from "react";
import { RefundActionView } from "./components/refund-action-view";
import { useRefundRequest, type RefundTarget } from "./use-refund-request";

/**
 * "Request a refund" action for a completed payment (buyer side).
 * Feature-root container composing the refund workflow hook with the pure
 * view; mount it from a completed-payment surface (e.g. transaction detail).
 */
export function RefundAction({
  target,
  label,
  t,
}: {
  target: RefundTarget;
  label?: string;
  t: (key: string) => string;
}): React.JSX.Element {
  return <RefundActionView model={useRefundRequest(target)} t={t} {...(label ? { label } : {})} />;
}
