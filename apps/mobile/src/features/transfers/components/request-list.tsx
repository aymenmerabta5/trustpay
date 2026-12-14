"use client";

import type * as React from "react";
import { Text, View } from "react-native";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { requestShareUrl } from "../links";
import { formatDateTime, formatMinor, type PaymentRequestItem } from "../models";
import type { RequestActionsView, RequestFlowView, RequestListsView } from "../models";
import { ShareLink } from "../share-link";
import { StatusBadge } from "./status-badge";

function RequestCard({
  request,
  t,
  children,
}: {
  request: PaymentRequestItem;
  t: (key: string) => string;
  children?: React.ReactNode;
}): React.JSX.Element {
  return (
    <Card>
      <CardContent className="gap-2 py-3">
        <View className="flex-row items-start justify-between gap-2">
          <Text className="flex-1 text-base font-medium">
            {formatMinor(request.amountMinor, request.currency)}
          </Text>
          <StatusBadge status={request.status} t={t} />
        </View>
        {request.note ? (
          <Text className="text-sm text-muted-foreground">{request.note}</Text>
        ) : null}
        {request.expiresAt ? (
          <Text className="text-xs text-muted-foreground">
            {`${t("request.expires")}: ${formatDateTime(request.expiresAt)}`}
          </Text>
        ) : null}
        <ShareLink link={requestShareUrl(request)} t={t} compact />
        {children}
      </CardContent>
    </Card>
  );
}

function EmptyRequests({ t }: { t: (key: string) => string }): React.JSX.Element {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("request.empty")}</CardTitle>
        <CardDescription>{t("request.description")}</CardDescription>
      </CardHeader>
    </Card>
  );
}

export function RequestList({
  lists,
  flow,
  actions,
  t,
}: {
  lists: RequestListsView;
  flow: RequestFlowView;
  actions: RequestActionsView;
  t: (key: string) => string;
}): React.JSX.Element {
  if (lists.loading && lists.outgoing.length === 0 && lists.incoming.length === 0) {
    return (
      <View className="gap-3">
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-20 w-full" />
      </View>
    );
  }
  return (
    <View className="gap-3">
      <Text accessibilityRole="header" className="text-xl font-semibold">
        {t("request.outgoing")}
      </Text>
      {lists.outgoing.length === 0 ? (
        <EmptyRequests t={t} />
      ) : (
        lists.outgoing.map((request) => (
          <RequestCard key={request.id} request={request} t={t}>
            {request.status === "pending" ? (
              <Button
                size="sm"
                variant="outline"
                disabled={flow.pending}
                onPress={() => actions.cancelRequest(request.id)}
              >
                {t("request.cancel")}
              </Button>
            ) : null}
          </RequestCard>
        ))
      )}

      <Text accessibilityRole="header" className="text-xl font-semibold">
        {t("request.incoming")}
      </Text>
      {lists.incoming.length === 0 ? (
        <EmptyRequests t={t} />
      ) : (
        lists.incoming.map((request) => (
          <RequestCard key={request.id} request={request} t={t}>
            {request.status === "pending" ? (
              <View className="flex-row flex-wrap gap-2">
                <Button size="sm" disabled={flow.pending} onPress={() => actions.pay(request.id)}>
                  {t("request.pay")}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={flow.pending}
                  onPress={() => actions.decline(request.id)}
                >
                  {t("request.decline")}
                </Button>
              </View>
            ) : null}
          </RequestCard>
        ))
      )}
    </View>
  );
}
