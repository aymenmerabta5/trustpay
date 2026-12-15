"use client";

import type * as React from "react";
import { ActivityIndicator, View } from "react-native";
import { useAdminIdentity } from "@/features/admin-users/queries";
import { useAuth } from "@/hooks/use-auth";
import { DisputeDetailWorkspace } from "./components/dispute-detail-workspace";
import { DisputesWorkspace } from "./components/disputes-workspace";
import { SignInRequired } from "./components/sign-in-required";
import { useDisputeDetail } from "./use-dispute-detail";
import { useDisputesPage } from "./use-disputes";
import { useDisputesT } from "./use-disputes-translations";

export function DisputesPage(): React.JSX.Element {
  const t = useDisputesT();
  const auth = useAuth();
  if (auth.isPending) return <Loading t={t} />;
  if (!auth.isAuthenticated) return <SignInRequired t={t} />;
  return <DisputesScreen />;
}

function DisputesScreen(): React.JSX.Element {
  const ws = useDisputesPage();
  const { isAdmin } = useAdminIdentity();
  return <DisputesWorkspace ws={ws} isAdmin={isAdmin} />;
}

export function DisputeDetailPage({ disputeId }: { disputeId: string }): React.JSX.Element {
  const t = useDisputesT();
  const auth = useAuth();
  if (auth.isPending) return <Loading t={t} />;
  if (!auth.isAuthenticated) return <SignInRequired t={t} />;
  return <DisputeDetailScreen disputeId={disputeId} />;
}

function DisputeDetailScreen({ disputeId }: { disputeId: string }): React.JSX.Element {
  return <DisputeDetailWorkspace ws={useDisputeDetail(disputeId)} />;
}

function Loading({ t }: { t: (key: string) => string }): React.JSX.Element {
  return (
    <View className="flex-1 items-center justify-center bg-background">
      <ActivityIndicator accessibilityLabel={t("common.loading")} />
    </View>
  );
}
