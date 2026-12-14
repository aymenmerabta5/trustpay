import { describe, expect, it } from "bun:test";
import { createOpenRouterLanguageModel } from "../agent/lib/openrouter-model";

describe("OpenRouter LanguageModelV3 adapter", () => {
  it("generates text and tool calls from OpenRouter JSON responses", async () => {
    let capturedBody: Record<string, unknown> | undefined;
    const model = createOpenRouterLanguageModel({
      modelId: "nvidia/nemotron-3.5-super-vl:free",
      apiKey: "test-key",
      fetchImpl: (async (_url, init) => {
        capturedBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
        return new Response(
          JSON.stringify({
            id: "gen-1",
            model: "nvidia/nemotron-3.5-super-vl:free",
            created: 1700000000,
            choices: [
              {
                finish_reason: "tool_calls",
                message: {
                  content: "Checking your route.",
                  tool_calls: [
                    {
                      id: "call_1",
                      type: "function",
                      function: {
                        name: "find_trustpay_route",
                        arguments: JSON.stringify({ goal: "send money" }),
                      },
                    },
                  ],
                },
              },
            ],
            usage: { prompt_tokens: 12, completion_tokens: 8 },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }) as typeof fetch,
    });

    const result = await model.doGenerate({
      prompt: [
        { role: "system", content: "You are TrustPay Guide." },
        { role: "user", content: [{ type: "text", text: "How do I send money?" }] },
      ],
      tools: [
        {
          type: "function",
          name: "find_trustpay_route",
          description: "Find TrustPay routes",
          inputSchema: { type: "object", properties: { goal: { type: "string" } } },
        },
      ],
    });

    expect(model.provider).toBe("openrouter");
    expect(capturedBody?.model).toBe("nvidia/nemotron-3.5-super-vl:free");
    expect(result.finishReason.unified).toBe("tool-calls");
    expect(result.content).toEqual([
      { type: "text", text: "Checking your route." },
      {
        type: "tool-call",
        toolCallId: "call_1",
        toolName: "find_trustpay_route",
        input: JSON.stringify({ goal: "send money" }),
      },
    ]);
  });

  it("streams text and tool calls from OpenRouter SSE chunks", async () => {
    const encoder = new TextEncoder();
    const sse = [
      'data: {"id":"gen-2","model":"nvidia/nemotron-3.5-super-vl:free","choices":[{"delta":{"content":"Go to /send"}}]}\n\n',
      'data: {"id":"gen-2","choices":[{"delta":{"tool_calls":[{"index":0,"id":"call_2","function":{"name":"explain_trustpay_feature","arguments":"{\\"feature\\":"}}]}}]}\n\n',
      'data: {"id":"gen-2","choices":[{"delta":{"tool_calls":[{"index":0,"function":{"arguments":"\\"send\\"}"}}]},"finish_reason":"tool_calls"}],"usage":{"prompt_tokens":10,"completion_tokens":6}}\n\n',
      "data: [DONE]\n\n",
    ].join("");

    const model = createOpenRouterLanguageModel({
      modelId: "nvidia/nemotron-3.5-super-vl:free",
      apiKey: "test-key",
      fetchImpl: (async () =>
        new Response(
          new ReadableStream({
            start(controller) {
              controller.enqueue(encoder.encode(sse));
              controller.close();
            },
          }),
          { status: 200, headers: { "content-type": "text/event-stream" } },
        )) as typeof fetch,
    });

    const { stream } = await model.doStream({
      prompt: [{ role: "user", content: [{ type: "text", text: "Help me send money" }] }],
    });

    const reader = stream.getReader();
    const parts: unknown[] = [];
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      parts.push(value);
    }

    expect(
      parts.some(
        (p) =>
          (p as { type: string; delta?: string }).type === "text-delta" &&
          (p as { delta?: string }).delta === "Go to /send",
      ),
    ).toBe(true);
    expect(
      parts.some(
        (p) =>
          (p as { type: string; toolName?: string; input?: string }).type === "tool-call" &&
          (p as { toolName?: string }).toolName === "explain_trustpay_feature" &&
          (p as { input?: string }).input === '{"feature":"send"}',
      ),
    ).toBe(true);
    expect(
      parts.some(
        (p) =>
          (p as { type: string; finishReason?: { unified: string } }).type === "finish" &&
          (p as { finishReason?: { unified: string } }).finishReason?.unified === "tool-calls",
      ),
    ).toBe(true);
  });
});
