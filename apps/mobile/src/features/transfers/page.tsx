"use client";

import type * as React from "react";
import { PaymentRequestWorkspace } from "./components/payment-request-workspace";
import { RequestWorkspace } from "./components/request-workspace";
import { SendWorkspace } from "./components/send-workspace";
import { usePaymentRequestToken } from "./use-payment-request-token";
import { useRequestMoney } from "./use-request-money";
import { useSendTransfer } from "./use-send-transfer";
import { useTransfersT } from "./use-transfers-translations";

export function SendPage(): React.JSX.Element {
  const t = useTransfersT();
  return <SendWorkspace {...useSendTransfer()} t={t} />;
}

export function RequestMoneyPage(): React.JSX.Element {
  const t = useTransfersT();
  return <RequestWorkspace {...useRequestMoney()} t={t} />;
}

export function PaymentRequestTokenPage({ token }: { token: string }): React.JSX.Element {
  const t = useTransfersT();
  return <PaymentRequestWorkspace {...usePaymentRequestToken(token)} t={t} />;
}
