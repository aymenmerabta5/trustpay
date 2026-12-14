"use client";

import type * as React from "react";
import { RequestWorkspace } from "./components/request-workspace";
import { SendWorkspace } from "./components/send-workspace";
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
