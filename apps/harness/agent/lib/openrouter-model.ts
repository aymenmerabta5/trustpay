import { Buffer } from "node:buffer";
import type { LanguageModel } from "ai";

export type OpenRouterLanguageModel = Extract<LanguageModel, { specificationVersion: "v3" }>;
type CallOptions = Parameters<OpenRouterLanguageModel["doGenerate"]>[0];
type GenerateResult = Awaited<ReturnType<OpenRouterLanguageModel["doGenerate"]>>;
type StreamResult = Awaited<ReturnType<OpenRouterLanguageModel["doStream"]>>;
type StreamPart = StreamResult["stream"] extends ReadableStream<infer T> ? T : never;
type ContentPart = GenerateResult["content"][number];
type FinishReason = GenerateResult["finishReason"];
type Usage = GenerateResult["usage"];

interface OpenRouterConfig {
  readonly modelId: string;
  readonly apiKey?: string;
  readonly baseUrl?: string;
  readonly fetchImpl?: typeof fetch;
}

interface OpenRouterToolCall {
  readonly id?: string;
  readonly index?: number;
  readonly type?: string;
  readonly function?: {
    readonly name?: string;
    readonly arguments?: string;
  };
}

interface OpenRouterResponseUsage {
  readonly prompt_tokens?: number;
  readonly completion_tokens?: number;
  readonly total_tokens?: number;
  readonly prompt_tokens_details?: { readonly cached_tokens?: number };
  readonly completion_tokens_details?: { readonly reasoning_tokens?: number };
}

interface OpenRouterChatCompletionResponse {
  readonly id?: string;
  readonly model?: string;
  readonly created?: number;
  readonly choices?: ReadonlyArray<{
    readonly finish_reason?: string | null;
    readonly message?: {
      readonly content?: string | null;
      readonly reasoning?: string | null;
      readonly reasoning_content?: string | null;
      readonly tool_calls?: ReadonlyArray<OpenRouterToolCall>;
    };
  }>;
  readonly usage?: OpenRouterResponseUsage;
  readonly error?: { readonly message?: string; readonly code?: string | number };
}

interface OpenRouterStreamChunk {
  readonly id?: string;
  readonly model?: string;
  readonly created?: number;
  readonly choices?: ReadonlyArray<{
    readonly finish_reason?: string | null;
    readonly delta?: {
      readonly content?: string | null;
      readonly reasoning?: string | null;
      readonly reasoning_content?: string | null;
      readonly tool_calls?: ReadonlyArray<OpenRouterToolCall>;
    };
  }>;
  readonly usage?: OpenRouterResponseUsage;
  readonly error?: { readonly message?: string; readonly code?: string | number };
}

const DEFAULT_BASE_URL = "https://openrouter.ai/api/v1";

function mapFinishReason(raw: string | null | undefined): FinishReason {
  switch (raw) {
    case "stop":
      return { unified: "stop", raw };
    case "length":
      return { unified: "length", raw };
    case "content_filter":
      return { unified: "content-filter", raw };
    case "tool_calls":
    case "function_call":
      return { unified: "tool-calls", raw };
    case "error":
      return { unified: "error", raw };
    default:
      return { unified: "other", raw: raw ?? undefined };
  }
}

function mapUsage(raw?: OpenRouterResponseUsage): Usage {
  const promptTotal = raw?.prompt_tokens;
  const cached = raw?.prompt_tokens_details?.cached_tokens;
  const completionTotal = raw?.completion_tokens;
  const reasoning = raw?.completion_tokens_details?.reasoning_tokens;
  return {
    inputTokens: {
      total: promptTotal,
      noCache:
        promptTotal !== undefined && cached !== undefined
          ? Math.max(0, promptTotal - cached)
          : promptTotal,
      cacheRead: cached,
      cacheWrite: undefined,
    },
    outputTokens: {
      total: completionTotal,
      text:
        completionTotal !== undefined && reasoning !== undefined
          ? Math.max(0, completionTotal - reasoning)
          : completionTotal,
      reasoning,
    },
  };
}

function stringifyToolOutput(output: unknown): string {
  if (!output || typeof output !== "object") return String(output ?? "");
  const record = output as Record<string, unknown>;
  switch (record.type) {
    case "text":
    case "error-text":
      return typeof record.value === "string" ? record.value : JSON.stringify(record.value ?? "");
    case "json":
    case "error-json":
      return JSON.stringify(record.value ?? null);
    case "execution-denied":
      return typeof record.reason === "string" ? record.reason : "Tool execution denied.";
    case "content":
      return JSON.stringify(record.value ?? []);
    default:
      return JSON.stringify(record);
  }
}

function fileDataToDataUrl(data: string | Uint8Array | URL, mediaType: string): string {
  if (data instanceof URL) return data.toString();
  if (typeof data === "string") {
    if (data.startsWith("http://") || data.startsWith("https://") || data.startsWith("data:")) {
      return data;
    }
    return `data:${mediaType};base64,${data}`;
  }
  return `data:${mediaType};base64,${Buffer.from(data).toString("base64")}`;
}

function convertPromptToMessages(prompt: CallOptions["prompt"]): Record<string, unknown>[] {
  const messages: Record<string, unknown>[] = [];
  for (const message of prompt) {
    if (message.role === "system") {
      messages.push({ role: "system", content: message.content });
      continue;
    }
    if (message.role === "user") {
      const parts: Record<string, unknown>[] = [];
      let allText = true;
      for (const part of message.content) {
        if (part.type === "text") {
          parts.push({ type: "text", text: part.text });
        } else if (part.type === "file") {
          if (part.mediaType.startsWith("image/")) {
            allText = false;
            parts.push({
              type: "image_url",
              image_url: { url: fileDataToDataUrl(part.data, part.mediaType) },
            });
          } else {
            parts.push({
              type: "text",
              text: `[Attached file: ${part.filename ?? "file"} (${part.mediaType})]`,
            });
          }
        }
      }
      if (allText) {
        messages.push({
          role: "user",
          content: parts.map((p) => String(p.text ?? "")).join("\n"),
        });
      } else {
        messages.push({ role: "user", content: parts });
      }
      continue;
    }
    if (message.role === "assistant") {
      const textChunks: string[] = [];
      const toolCalls: Record<string, unknown>[] = [];
      for (const part of message.content) {
        if (part.type === "text") {
          textChunks.push(part.text);
        } else if (part.type === "tool-call") {
          toolCalls.push({
            id: part.toolCallId,
            type: "function",
            function: {
              name: part.toolName,
              arguments:
                typeof part.input === "string" ? part.input : JSON.stringify(part.input ?? {}),
            },
          });
        }
      }
      const assistantMessage: Record<string, unknown> = {
        role: "assistant",
        content: textChunks.length > 0 ? textChunks.join("") : null,
      };
      if (toolCalls.length > 0) assistantMessage.tool_calls = toolCalls;
      messages.push(assistantMessage);
      continue;
    }
    if (message.role === "tool") {
      for (const part of message.content) {
        if (part.type === "tool-result") {
          messages.push({
            role: "tool",
            tool_call_id: part.toolCallId,
            content: stringifyToolOutput(part.output),
          });
        } else if (part.type === "tool-approval-response") {
          messages.push({
            role: "tool",
            tool_call_id: part.approvalId,
            content: part.approved
              ? `Approved${part.reason ? `: ${part.reason}` : ""}`
              : `Denied${part.reason ? `: ${part.reason}` : ""}`,
          });
        }
      }
    }
  }
  return messages;
}

function buildRequestBody(
  modelId: string,
  options: CallOptions,
  stream: boolean,
): Record<string, unknown> {
  const body: Record<string, unknown> = {
    model: modelId,
    messages: convertPromptToMessages(options.prompt),
    stream,
  };
  if (stream) body.stream_options = { include_usage: true };
  if (options.maxOutputTokens !== undefined) body.max_tokens = options.maxOutputTokens;
  if (options.temperature !== undefined) body.temperature = options.temperature;
  if (options.topP !== undefined) body.top_p = options.topP;
  if (options.topK !== undefined) body.top_k = options.topK;
  if (options.presencePenalty !== undefined) body.presence_penalty = options.presencePenalty;
  if (options.frequencyPenalty !== undefined) body.frequency_penalty = options.frequencyPenalty;
  if (options.stopSequences?.length) body.stop = options.stopSequences;
  if (options.seed !== undefined) body.seed = options.seed;

  if (options.responseFormat?.type === "json") {
    body.response_format = options.responseFormat.schema
      ? {
          type: "json_schema",
          json_schema: {
            name: options.responseFormat.name ?? "response",
            description: options.responseFormat.description,
            schema: options.responseFormat.schema,
          },
        }
      : { type: "json_object" };
  }

  const functionTools = (options.tools ?? []).filter((tool) => tool.type === "function");
  if (functionTools.length > 0) {
    body.tools = functionTools.map((tool) => ({
      type: "function",
      function: {
        name: tool.name,
        description: tool.description,
        parameters: tool.inputSchema,
      },
    }));
    if (options.toolChoice) {
      switch (options.toolChoice.type) {
        case "auto":
        case "none":
        case "required":
          body.tool_choice = options.toolChoice.type;
          break;
        case "tool":
          body.tool_choice = {
            type: "function",
            function: { name: options.toolChoice.toolName },
          };
          break;
      }
    }
  }

  return body;
}

function resolveApiKey(explicit?: string): string {
  const key = explicit?.trim() || process.env.OPENROUTER_API_KEY?.trim();
  if (!key || key.startsWith("REPLACE_WITH")) {
    throw new Error("OPENROUTER_API_KEY is missing or unconfigured.");
  }
  return key;
}

function buildHeaders(
  apiKey: string,
  extraHeaders?: Record<string, string | undefined>,
): Record<string, string> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${apiKey}`,
    "Content-Type": "application/json",
    "X-Title": "TrustPay Guide",
  };
  if (extraHeaders) {
    for (const [key, value] of Object.entries(extraHeaders)) {
      if (value !== undefined) headers[key] = value;
    }
  }
  return headers;
}

export function createOpenRouterLanguageModel(config: OpenRouterConfig): OpenRouterLanguageModel {
  const baseUrl = (config.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, "");
  const fetchFn = config.fetchImpl ?? fetch;

  return {
    specificationVersion: "v3",
    provider: "openrouter",
    modelId: config.modelId,
    supportedUrls: {},

    async doGenerate(options) {
      const apiKey = resolveApiKey(config.apiKey);
      const body = buildRequestBody(config.modelId, options, false);
      const response = await fetchFn(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers: buildHeaders(apiKey, options.headers),
        body: JSON.stringify(body),
        signal: options.abortSignal,
      });

      const rawText = await response.text();
      if (!response.ok) {
        throw new Error(`OpenRouter request failed (${response.status}): ${rawText.slice(0, 400)}`);
      }

      const payload = JSON.parse(rawText) as OpenRouterChatCompletionResponse;
      if (payload.error?.message) {
        throw new Error(`OpenRouter error: ${payload.error.message}`);
      }

      const choice = payload.choices?.[0];
      const message = choice?.message;
      const content: ContentPart[] = [];
      const reasoning = message?.reasoning ?? message?.reasoning_content;
      if (typeof reasoning === "string" && reasoning.length > 0) {
        content.push({ type: "reasoning", text: reasoning });
      }
      if (typeof message?.content === "string" && message.content.length > 0) {
        content.push({ type: "text", text: message.content });
      }
      for (const [index, toolCall] of (message?.tool_calls ?? []).entries()) {
        if (!toolCall.function?.name) continue;
        content.push({
          type: "tool-call",
          toolCallId: toolCall.id || `openrouter-call-${index}`,
          toolName: toolCall.function.name,
          input: toolCall.function.arguments ?? "{}",
        });
      }

      return {
        content,
        finishReason: mapFinishReason(choice?.finish_reason),
        usage: mapUsage(payload.usage),
        warnings: [],
        request: { body },
        response: {
          id: payload.id,
          modelId: payload.model ?? config.modelId,
          timestamp: payload.created ? new Date(payload.created * 1000) : new Date(),
          body: payload,
        },
      };
    },

    async doStream(options) {
      const apiKey = resolveApiKey(config.apiKey);
      const body = buildRequestBody(config.modelId, options, true);
      const response = await fetchFn(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers: buildHeaders(apiKey, options.headers),
        body: JSON.stringify(body),
        signal: options.abortSignal,
      });

      if (!response.ok || !response.body) {
        const errorText = await response.text().catch(() => "");
        throw new Error(
          `OpenRouter stream failed (${response.status}): ${errorText.slice(0, 400)}`,
        );
      }

      const upstreamBody = response.body;
      const stream = new ReadableStream<StreamPart>({
        async start(controller) {
          const reader = upstreamBody.getReader();
          const decoder = new TextDecoder();
          let buffer = "";
          let sentMeta = false;
          let textStarted = false;
          let reasoningStarted = false;
          const textId = "openrouter-text-0";
          const reasoningId = "openrouter-reasoning-0";
          let finishReason: FinishReason = { unified: "other", raw: undefined };
          let usage: Usage = mapUsage(undefined);
          const pendingTools = new Map<
            number,
            { id: string; name: string; args: string; started: boolean }
          >();

          const closeTextAndReasoning = () => {
            if (reasoningStarted) {
              controller.enqueue({ type: "reasoning-end", id: reasoningId });
              reasoningStarted = false;
            }
            if (textStarted) {
              controller.enqueue({ type: "text-end", id: textId });
              textStarted = false;
            }
          };

          const flushTools = () => {
            for (const entry of [...pendingTools.entries()].sort((a, b) => a[0] - b[0])) {
              const tool = entry[1];
              if (tool.started) {
                controller.enqueue({ type: "tool-input-end", id: tool.id });
              }
              if (tool.name) {
                controller.enqueue({
                  type: "tool-call",
                  toolCallId: tool.id,
                  toolName: tool.name,
                  input: tool.args || "{}",
                });
              }
            }
            pendingTools.clear();
          };

          controller.enqueue({ type: "stream-start", warnings: [] });

          try {
            while (true) {
              const { value, done } = await reader.read();
              if (done) break;
              buffer += decoder.decode(value, { stream: true });

              const lines = buffer.split(/\r?\n/);
              buffer = lines.pop() ?? "";

              for (const rawLine of lines) {
                const line = rawLine.trim();
                if (!line || line.startsWith(":")) continue;
                if (!line.startsWith("data:")) continue;
                const data = line.slice(5).trim();
                if (data === "[DONE]") continue;

                let chunk: OpenRouterStreamChunk;
                try {
                  chunk = JSON.parse(data) as OpenRouterStreamChunk;
                } catch {
                  continue;
                }

                if (chunk.error?.message) {
                  controller.enqueue({
                    type: "error",
                    error: new Error(`OpenRouter error: ${chunk.error.message}`),
                  });
                  continue;
                }

                if (!sentMeta && (chunk.id || chunk.model)) {
                  sentMeta = true;
                  controller.enqueue({
                    type: "response-metadata",
                    id: chunk.id,
                    modelId: chunk.model ?? config.modelId,
                    timestamp: chunk.created ? new Date(chunk.created * 1000) : new Date(),
                  });
                }

                if (chunk.usage) {
                  usage = mapUsage(chunk.usage);
                }

                const choice = chunk.choices?.[0];
                if (!choice) continue;
                if (choice.finish_reason) {
                  finishReason = mapFinishReason(choice.finish_reason);
                }

                const delta = choice.delta;
                if (!delta) continue;

                const reasoningDelta = delta.reasoning ?? delta.reasoning_content;
                if (typeof reasoningDelta === "string" && reasoningDelta.length > 0) {
                  if (!reasoningStarted) {
                    reasoningStarted = true;
                    controller.enqueue({ type: "reasoning-start", id: reasoningId });
                  }
                  controller.enqueue({
                    type: "reasoning-delta",
                    id: reasoningId,
                    delta: reasoningDelta,
                  });
                }

                if (typeof delta.content === "string" && delta.content.length > 0) {
                  if (reasoningStarted) {
                    controller.enqueue({ type: "reasoning-end", id: reasoningId });
                    reasoningStarted = false;
                  }
                  if (!textStarted) {
                    textStarted = true;
                    controller.enqueue({ type: "text-start", id: textId });
                  }
                  controller.enqueue({ type: "text-delta", id: textId, delta: delta.content });
                }

                for (const tc of delta.tool_calls ?? []) {
                  const index = tc.index ?? 0;
                  let entry = pendingTools.get(index);
                  if (!entry) {
                    entry = {
                      id: tc.id || `openrouter-call-${index}`,
                      name: tc.function?.name ?? "",
                      args: "",
                      started: false,
                    };
                    pendingTools.set(index, entry);
                  }
                  if (tc.id && entry.id.startsWith("openrouter-call-") && !entry.started) {
                    entry.id = tc.id;
                  }
                  if (tc.function?.name && !entry.name) {
                    entry.name = tc.function.name;
                  }
                  if (!entry.started && entry.name) {
                    closeTextAndReasoning();
                    entry.started = true;
                    controller.enqueue({
                      type: "tool-input-start",
                      id: entry.id,
                      toolName: entry.name,
                    });
                  }
                  if (
                    typeof tc.function?.arguments === "string" &&
                    tc.function.arguments.length > 0
                  ) {
                    entry.args += tc.function.arguments;
                    if (entry.started) {
                      controller.enqueue({
                        type: "tool-input-delta",
                        id: entry.id,
                        delta: tc.function.arguments,
                      });
                    }
                  }
                }
              }
            }

            const hadToolCalls = pendingTools.size > 0;
            closeTextAndReasoning();
            flushTools();
            if (finishReason.unified === "other") {
              finishReason = {
                unified: hadToolCalls ? "tool-calls" : "stop",
                raw: finishReason.raw,
              };
            }
            controller.enqueue({ type: "finish", finishReason, usage });
            controller.close();
          } catch (error) {
            controller.enqueue({ type: "error", error });
            controller.close();
          } finally {
            reader.releaseLock();
          }
        },
      });

      return {
        stream,
        request: { body },
        response: { headers: Object.fromEntries(response.headers.entries()) },
      };
    },
  };
}
