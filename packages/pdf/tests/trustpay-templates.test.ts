import { describe, expect, it } from "bun:test";
import * as React from "react";
import { renderPdfToBuffer } from "../src/lib/render";
import { ReceiptTemplate } from "../src/templates/receipt";
import { StatementTemplate } from "../src/templates/statement";

const header = Buffer.from("%PDF-").toString("ascii");

describe("TrustPay PDF templates", () => {
  it("renders a receipt PDF (en)", async () => {
    const buffer = await renderPdfToBuffer(
      React.createElement(ReceiptTemplate, {
        data: {
          paymentId: "pay_test_1",
          kind: "transfer",
          currency: "USD",
          createdAt: new Date("2026-01-15T00:00:00Z"),
          lines: [
            {
              walletId: "w1",
              amountMinor: -5000,
              balanceAfterMinor: 45000,
              kind: "debit",
              sequence: 0,
            },
          ],
        },
        locale: "en",
      }),
    );
    expect(buffer.subarray(0, 5).toString("ascii")).toBe(header);
    expect(buffer.length).toBeGreaterThan(1000);
  });

  it("renders a statement PDF (fr)", async () => {
    const buffer = await renderPdfToBuffer(
      React.createElement(StatementTemplate, {
        data: {
          walletId: "w1",
          currency: "EUR",
          from: new Date("2026-01-01T00:00:00Z"),
          to: new Date("2026-02-01T00:00:00Z"),
          openingMinor: 0,
          closingMinor: 6500,
          totalsMinor: { inMinor: 10000, outMinor: 3500 },
          lines: [
            {
              id: "l1",
              createdAt: new Date("2026-01-10T00:00:00Z"),
              kind: "credit",
              amountMinor: 10000,
              balanceAfterMinor: 10000,
            },
          ],
        },
        locale: "fr",
      }),
    );
    expect(buffer.subarray(0, 5).toString("ascii")).toBe(header);
    expect(buffer.length).toBeGreaterThan(1000);
  });
});
