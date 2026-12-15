"use client";

import type * as React from "react";
import { ActivityIndicator, View } from "react-native";
import { useAuth } from "@/hooks/use-auth";
import { RecurringWorkspace } from "./components/recurring-workspace";
import { SignInRequired } from "./components/sign-in-required";
import { useLifecycleT } from "./use-lifecycle-translations";
import { useRecurring } from "./use-recurring";
import { useRefundReviews } from "./use-refund-reviews";

export function RecurringPage(): React.JSX.Element {
  const t = useLifecycleT();
  const auth = useAuth();
  if (auth.isPending) {
    return (
      <View className="flex-1 items-center justify-center bg-background">
        <ActivityIndicator accessibilityLabel={t("common.loading")} />
      </View>
    );
  }
  if (!auth.isAuthenticated) return <SignInRequired t={t} />;
  return <RecurringScreen t={t} />;
}

function RecurringScreen({ t }: { t: (key: string) => string }): React.JSX.Element {
  const recurring = useRecurring();
  const reviews = useRefundReviews();
  return <RecurringWorkspace {...recurring} reviews={reviews} t={t} />;
}
