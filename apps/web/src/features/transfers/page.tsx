"use client";

import type * as React from "react";
import { PaymentRequestWorkspace } from "./components/payment-request-workspace";
import { RequestWorkspace } from "./components/request-workspace";
import { SendWorkspace } from "./components/send-workspace";
import { usePaymentRequestToken } from "./use-payment-request-token";
import { useRequestMoney } from "./use-request-money";
import { useSendTransfer } from "./use-send-transfer";

export function SendPage(): React.JSX.Element {
  return <SendWorkspace ws={useSendTransfer()} />;
}

export function RequestMoneyPage(): React.JSX.Element {
  return <RequestWorkspace ws={useRequestMoney()} />;
}

export function PaymentRequestTokenPage({ token }: { token: string }): React.JSX.Element {
  const ws = usePaymentRequestToken(token);
  return <PaymentRequestWorkspace {...ws} />;
}
