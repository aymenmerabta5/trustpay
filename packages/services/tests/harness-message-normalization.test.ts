import { describe, expect, test } from "bun:test";
import { normalizeHarnessMessageBody } from "../src/harness/message-normalization";

describe("normalizeHarnessMessageBody", () => {
  test("redacts a string message", () => {
    const result = normalizeHarnessMessageBody({
      message: "my card is 4242 4242 4242 4242",
    });
    expect(result.body.message).toBe("my card is [REDACTED_CARD]");
    expect(result.findings).toEqual([{ kind: "card", count: 1 }]);
  });

  test("redacts text parts in a message array", () => {
    const result = normalizeHarnessMessageBody({
      message: [
        { type: "text", text: "IBAN GB82 WEST 1234 5698 7654 32" },
        { type: "text", text: "cvv: 123" },
      ],
    });
    expect(result.body.message).toEqual([
      { type: "text", text: "IBAN [REDACTED_IBAN]" },
      { type: "text", text: "cvv: [REDACTED_CVV]" },
    ]);
    expect(result.findings).toEqual([
      { kind: "cvv", count: 1 },
      { kind: "iban", count: 1 },
    ]);
  });

  test("redacts a file part filename but leaves its data untouched", () => {
    const data = "4242 4242 4242 4242";
    const result = normalizeHarnessMessageBody({
      message: [
        {
          type: "file",
          mediaType: "image/png",
          data,
          filename: "card-4242 4242 4242 4242.png",
        },
      ],
    });
    const parts = result.body.message as Array<Record<string, unknown>>;
    expect(parts[0].filename).toBe("card-[REDACTED_CARD].png");
    expect(parts[0].data).toBe(data);
    expect(parts[0].mediaType).toBe("image/png");
  });

  test("redacts nested clientContext string leaves, arrays and plain strings", () => {
    const nested = normalizeHarnessMessageBody({
      clientContext: {
        locale: "en",
        nested: { note: "password: hunter2", values: ["cvv: 123", 42] },
      },
    });
    expect(nested.body.clientContext).toEqual({
      locale: "en",
      nested: { note: "password: [REDACTED_PASSWORD]", values: ["cvv: [REDACTED_CVV]", 42] },
    });

    expect(
      normalizeHarnessMessageBody({ clientContext: "sk_live_abc123" }).body.clientContext,
    ).toBe("[REDACTED_SECRET]");
    expect(
      normalizeHarnessMessageBody({ clientContext: ["tp_test_abc", "safe"] }).body.clientContext,
    ).toEqual(["[REDACTED_SECRET]", "safe"]);
  });

  test("redacts inputResponses text only", () => {
    const result = normalizeHarnessMessageBody({
      inputResponses: [
        { requestId: "req_1", optionId: "opt_1", text: "my card 4242 4242 4242 4242" },
        { requestId: "req_2" },
      ],
    });
    expect(result.body.inputResponses).toEqual([
      { requestId: "req_1", optionId: "opt_1", text: "my card [REDACTED_CARD]" },
      { requestId: "req_2" },
    ]);
  });

  test("leaves every other field untouched", () => {
    const body = {
      forwardedPrincipal: { principalId: "user_1", attributes: { email: "a@b.c" } },
      operationId: "op_1",
      callback: "https://example.com/hook?token=sk_live_abc123",
      outputSchema: { type: "object" },
      turnPolicy: { maxTurns: 3 },
      mode: "chat",
      capabilities: ["text"],
    };
    const result = normalizeHarnessMessageBody(body);
    expect(result.body).toEqual(body);
    expect(result.findings).toEqual([]);
  });

  test("never mutates the input object", () => {
    const body = {
      message: "card 4242 4242 4242 4242",
      clientContext: { note: "cvv: 123" },
    };
    const snapshot = JSON.stringify(body);
    const result = normalizeHarnessMessageBody(body);
    expect(JSON.stringify(body)).toBe(snapshot);
    expect(result.body).not.toBe(body);
    expect(result.body.clientContext).not.toBe(body.clientContext);
  });

  test("returns the empty shape for empty input", () => {
    expect(normalizeHarnessMessageBody({})).toEqual({ body: {}, findings: [] });
    expect(normalizeHarnessMessageBody({ message: "" })).toEqual({
      body: { message: "" },
      findings: [],
    });
    expect(normalizeHarnessMessageBody({ message: [{ type: "text", text: "" }] })).toEqual({
      body: { message: [{ type: "text", text: "" }] },
      findings: [],
    });
  });

  test("aggregates findings across message, clientContext and inputResponses", () => {
    const result = normalizeHarnessMessageBody({
      message: "4242 4242 4242 4242",
      clientContext: { note: "4242 4242 4242 4242" },
      inputResponses: [{ requestId: "req_1", text: "4242 4242 4242 4242" }],
    });
    expect(result.findings).toEqual([{ kind: "card", count: 3 }]);
  });
});
