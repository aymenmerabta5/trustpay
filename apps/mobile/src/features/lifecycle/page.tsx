"use client";

import type * as React from "react";
import { RecurringWorkspace } from "./components/recurring-workspace";
import { useLifecycleT } from "./use-lifecycle-translations";
import { useRecurring } from "./use-recurring";
import { useRefundReviews } from "./use-refund-reviews";

export function RecurringPage(): React.JSX.Element {
  const t = useLifecycleT();
  const recurring = useRecurring();
  const reviews = useRefundReviews();
  return <RecurringWorkspace {...recurring} reviews={reviews} t={t} />;
}
