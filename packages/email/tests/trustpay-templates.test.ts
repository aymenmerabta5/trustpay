import { describe, expect, it } from "bun:test";
import * as React from "react";
import { render } from "react-email";
import PaymentReceivedEmail from "../src/templates/PaymentReceived";
import PaymentSentEmail from "../src/templates/PaymentSent";
import SecurityAlertEmail from "../src/templates/SecurityAlert";
import PayoutRefundNoticeEmail from "../src/templates/PayoutRefundNotice";

describe("TrustPay email templates", () => {
  it("renders payment received (en) and sent (fr)", async () => {
    const received = await render(
      React.createElement(PaymentReceivedEmail, { amount: "$50.00", locale: "en" }),
    );
    expect(received).toContain("Payment received");
    expect(received).toContain("$50.00");

    const sent = await render(
      React.createElement(PaymentSentEmail, { amount: "50,00 $", locale: "fr" }),
    );
    expect(sent).toContain("Paiement envoyé");
  });

  it("renders security alert (ar, RTL) and payout/refund notice", async () => {
    const alert = await render(
      React.createElement(SecurityAlertEmail, { locale: "ar", challenge: true }),
    );
    expect(alert).toContain('dir="rtl"');
    expect(alert).toContain("يلزم التحقق الأمني");

    const refund = await render(
      React.createElement(PayoutRefundNoticeEmail, {
        amount: "$10.00",
        kind: "refund",
        locale: "en",
      }),
    );
    expect(refund).toContain("Refund created");
    expect(refund).toContain("$10.00");
  });
});
