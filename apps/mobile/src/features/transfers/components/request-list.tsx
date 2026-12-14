"use client";

import type * as React from "react";
import { Text, View } from "react-native";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatMinor, type PaymentRequestItem } from "../models";
import type { RequestActionsView, RequestFlowView, RequestListsView } from "../models";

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
      <CardContent className="gap-1 py-3">
        <Text>
          {formatMinor(request.amountMinor, request.currency)} · {request.status}
        </Text>
        {request.note ? (
          <Text className="text-sm text-muted-foreground">{request.note}</Text>
        ) : null}
        <Text className="text-xs text-muted-foreground">
          {`${t("request.linkLabel")}: /request/${request.token ?? request.id}`}
        </Text>
        {children}
      </CardContent>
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
    return <Skeleton className="h-20 w-full" />;
  }
  return (
    <>
      <Text className="text-xl font-semibold">{t("request.outgoing")}</Text>
      {lists.outgoing.length === 0 ? (
        <Text className="text-muted-foreground">{t("request.empty")}</Text>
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

      <Text className="text-xl font-semibold">{t("request.incoming")}</Text>
      {lists.incoming.length === 0 ? (
        <Text className="text-muted-foreground">{t("request.empty")}</Text>
      ) : (
        lists.incoming.map((request) => (
          <RequestCard key={request.id} request={request} t={t}>
            {request.status === "pending" ? (
              <View className="flex-row gap-2">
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
    </>
  );
}
