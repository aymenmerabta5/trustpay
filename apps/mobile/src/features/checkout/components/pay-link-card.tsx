import type * as React from "react";
import { Card, CardContent } from "@/components/ui/card";
import { isLinkExpired } from "../models";
import type { usePayToken } from "../use-pay-token";
import { PayConfirmForm } from "./pay-confirm-form";
import { PayLinkSummary } from "./pay-link-summary";
import { PayQrPanel } from "./pay-qr-panel";

/** One payment link: summary, QR verification and the pay action. */
export function PayLinkCard({ ws }: { ws: ReturnType<typeof usePayToken> }): React.JSX.Element {
  const { link } = ws;
  if (!link) return <></>;
  const closed = link.status !== "active" || isLinkExpired(link);

  return (
    <Card>
      <CardContent className="gap-3">
        <PayLinkSummary ws={ws} />
        {!closed ? (
          <>
            <PayQrPanel ws={ws} />
            <PayConfirmForm ws={ws} />
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}
