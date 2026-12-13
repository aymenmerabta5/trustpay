export interface HarnessSessionCursor {
  readonly sessionId: string;
  readonly nextIndex: number;
}

export interface HarnessInvokeResult {
  readonly message: string;
  readonly session: HarnessSessionCursor;
  readonly status: "completed" | "waiting";
}

export interface HarnessTransportRequest {
  readonly body?: string;
  readonly method: "GET" | "POST";
  readonly signal?: AbortSignal;
}

export interface HarnessTransport {
  request(path: string, input: HarnessTransportRequest): Promise<Response>;
}

export interface HarnessInvokeOptions {
  readonly onText?: (text: string) => void;
  readonly signal?: AbortSignal;
  readonly timeoutMs?: number;
}

type JsonObject = Record<string, unknown>;
type HarnessEvent = { readonly type: string; readonly data: JsonObject };

const MAX_MESSAGE_LENGTH = 64 * 1024;
const MAX_EVENT_BATCH_BYTES = 2 * 1024 * 1024;
const SESSION_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,255}$/;

export class HarnessClientError extends Error {
  readonly status: number | null;

  constructor(message: string, status: number | null = null) {
    super(message);
    this.name = "HarnessClientError";
    this.status = status;
  }
}

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function throwIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw new HarnessClientError("The Harness request was cancelled.");
}

async function pause(ms: number, signal: AbortSignal | undefined): Promise<void> {
  throwIfAborted(signal);
  await new Promise<void>((resolve, reject) => {
    const cancel = () => {
      clearTimeout(timer);
      reject(new HarnessClientError("The Harness request was cancelled."));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", cancel);
      resolve();
    }, ms);
    signal?.addEventListener("abort", cancel, { once: true });
  });
}

async function responseError(response: Response): Promise<HarnessClientError> {
  const declared = Number(response.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > MAX_EVENT_BATCH_BYTES) {
    return new HarnessClientError(
      "The Harness service returned an oversized error.",
      response.status,
    );
  }
  const source = await response.text();
  if (source.length > MAX_EVENT_BATCH_BYTES) {
    return new HarnessClientError(
      "The Harness service returned an oversized error.",
      response.status,
    );
  }
  try {
    const value: unknown = JSON.parse(source);
    if (isObject(value)) {
      const message = text(value.error) ?? text(value.message);
      if (message) return new HarnessClientError(message, response.status);
    }
  } catch {
    // Non-JSON upstream failures use the stable status fallback below.
  }
  return new HarnessClientError(
    "Harness request failed with status " + String(response.status) + ".",
    response.status,
  );
}

async function expectSuccess(response: Response): Promise<Response> {
  if (!response.ok) throw await responseError(response);
  return response;
}

async function acceptedSessionId(response: Response, fallback: string | null): Promise<string> {
  const source = await response.text();
  let value: unknown;
  try {
    value = JSON.parse(source);
  } catch {
    throw new HarnessClientError("The Harness service returned invalid JSON.", response.status);
  }
  const fromBody = isObject(value) ? text(value.sessionId) : null;
  const candidate = fallback ?? fromBody ?? response.headers.get("x-eve-session-id");
  if (!candidate || !SESSION_ID_PATTERN.test(candidate)) {
    throw new HarnessClientError(
      "The Harness service omitted a valid session id.",
      response.status,
    );
  }
  return candidate;
}

function parseEvents(source: string): HarnessEvent[] {
  if (source.length > MAX_EVENT_BATCH_BYTES) {
    throw new HarnessClientError("The Harness event batch is too large.");
  }
  const events: HarnessEvent[] = [];
  for (const line of source.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    let value: unknown;
    try {
      value = JSON.parse(trimmed);
    } catch {
      throw new HarnessClientError("The Harness event stream contained invalid JSON.");
    }
    if (!isObject(value) || typeof value.type !== "string") {
      throw new HarnessClientError("The Harness event stream contained an invalid event.");
    }
    events.push({ type: value.type, data: isObject(value.data) ? value.data : {} });
  }
  return events;
}

function failureMessage(event: HarnessEvent): string {
  return text(event.data.message) ?? text(event.data.error) ?? "The Harness session failed.";
}

export function createHarnessClient(transport: HarnessTransport) {
  return {
    async invoke(
      message: string,
      previous: HarnessSessionCursor | null = null,
      options: HarnessInvokeOptions = {},
    ): Promise<HarnessInvokeResult> {
      const normalized = message.trim();
      if (!normalized) throw new HarnessClientError("Enter a message for Harness.");
      if (normalized.length > MAX_MESSAGE_LENGTH)
        throw new HarnessClientError("The Harness message is too large.");
      if (previous && !SESSION_ID_PATTERN.test(previous.sessionId)) {
        throw new HarnessClientError("The saved Harness session id is invalid.");
      }
      if (previous && (!Number.isSafeInteger(previous.nextIndex) || previous.nextIndex < 0)) {
        throw new HarnessClientError("The saved Harness stream cursor is invalid.");
      }

      throwIfAborted(options.signal);
      const postPath = previous
        ? "/api/agent/harness/v1/session/" + encodeURIComponent(previous.sessionId)
        : "/api/agent/harness/v1/session";
      const accepted = await expectSuccess(
        await transport.request(postPath, {
          body: JSON.stringify({ message: normalized }),
          method: "POST",
          signal: options.signal,
        }),
      );
      const sessionId = await acceptedSessionId(accepted, previous?.sessionId ?? null);
      let nextIndex = previous?.nextIndex ?? 0;
      let assistantMessage = "";
      const deadline = Date.now() + (options.timeoutMs ?? 120_000);

      for (;;) {
        throwIfAborted(options.signal);
        if (Date.now() > deadline) throw new HarnessClientError("Timed out waiting for Harness.");
        const streamPath =
          "/api/agent/harness/v1/session/" +
          encodeURIComponent(sessionId) +
          "/stream?startIndex=" +
          String(nextIndex) +
          "&includeTailIndex=1";
        const stream = await expectSuccess(
          await transport.request(streamPath, { method: "GET", signal: options.signal }),
        );
        const declared = Number(stream.headers.get("content-length") ?? "0");
        if (Number.isFinite(declared) && declared > MAX_EVENT_BATCH_BYTES) {
          throw new HarnessClientError("The Harness event batch is too large.", stream.status);
        }
        const events = parseEvents(await stream.text());
        nextIndex += events.length;

        for (const event of events) {
          if (event.type === "message.appended") {
            assistantMessage =
              text(event.data.message) ?? assistantMessage + (text(event.data.messageDelta) ?? "");
            options.onText?.(assistantMessage);
          } else if (event.type === "message.completed") {
            assistantMessage = text(event.data.message) ?? assistantMessage;
            options.onText?.(assistantMessage);
          } else if (event.type === "session.failed" || event.type === "turn.failed") {
            throw new HarnessClientError(failureMessage(event));
          } else if (event.type === "session.completed" || event.type === "session.waiting") {
            return {
              message: assistantMessage,
              session: { sessionId, nextIndex },
              status: event.type === "session.completed" ? "completed" : "waiting",
            };
          }
        }
        await pause(250, options.signal);
      }
    },
  };
}
