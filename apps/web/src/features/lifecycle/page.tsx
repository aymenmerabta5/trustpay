"use client";

import type * as React from "react";
import { RecurringWorkspace } from "./components/recurring-workspace";
import { useRecurring } from "./use-recurring";
import { useRefundReviews } from "./use-refund-reviews";

export function RecurringPage(): React.JSX.Element {
  return <RecurringWorkspace recurring={useRecurring()} reviews={useRefundReviews()} />;
}
