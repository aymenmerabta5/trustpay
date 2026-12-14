/**
 * Answer composition adapter.
 *
 * The harness agent normally composes the answer itself from retrieved
 * passages. This adapter exists for programmatic `ask` calls (CLI, API): it
 * asks a small chat model through an OpenAI-compatible endpoint and returns a
 * strictly-shaped answer. Any failure returns `null`, and the service falls
 * back to its deterministic extractive answer.
 */

import { RetrievalError, type AnswerPort } from "@repo/services/retrieval";
import type { RetrievalConfig } from "./config";

interface ChatCompletionResponse {
  choices?: { message?: { content?: string } }[];
}

function joinUrl(base: string, suffix: string): string {
  return `${base.replace(/\/+$/, "")}${suffix}`;
}

function systemPrompt(locale: string): string {
  return [
    "You are TrustPay Guide, the built-in assistant of TrustPay, a simulated payments platform.",
    "Answer ONLY from the numbered passages provided by the user.",
    "Rules:",
    "- Cite every factual sentence with the passage id in square brackets, e.g. [kb_wallet#wallet#0].",
    "- Never invent passage ids, routes, fees, limits or account data.",
    "- If the passages do not contain the answer, abstain instead of guessing.",
    "- TrustPay uses simulated money; never imply real funds are involved.",
    `- Reply in the user's language (locale: ${locale}). Keep route paths, API names, codes and currency codes in Latin script.`,
    'Return one JSON object: {"answer": string, "citations": string[], "abstained": boolean, "confidence": "low" | "medium" | "high"}.',
  ].join("\n");
}

function parseAnswer(content: string): {
  answer: string;
  citations: string[];
  abstained: boolean;
  confidence: "low" | "medium" | "high";
} | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    const fenced = content.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (!fenced) return null;
    try {
      parsed = JSON.parse(fenced[1]!);
    } catch {
      return null;
    }
  }
  if (typeof parsed !== "object" || parsed === null) return null;
  const record = parsed as Record<string, unknown>;
  if (typeof record.answer !== "string") return null;
  const citations = Array.isArray(record.citations)
    ? record.citations.filter((value): value is string => typeof value === "string")
    : [];
  const abstained = record.abstained === true;
  const confidence =
    record.confidence === "high" || record.confidence === "medium" ? record.confidence : "low";
  return { answer: record.answer, citations, abstained, confidence };
}

export function createGatewayAnswerer(config: RetrievalConfig["answer"]): AnswerPort | null {
  if (config.mode === "off" || !config.url || !config.apiKey) return null;
  const endpoint = joinUrl(
    config.url,
    config.url.endsWith("/v1") ? "/chat/completions" : "/v1/chat/completions",
  );
  return {
    model: config.model,
    async answer({ question, locale, passages }) {
      const context = passages
        .map(
          (passage) =>
            `[${passage.chunkId}] ${passage.title} › ${passage.sectionHeading}\n${passage.content}`,
        )
        .join("\n\n---\n\n");
      let response: Response;
      try {
        response = await fetch(endpoint, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            authorization: `Bearer ${config.apiKey}`,
          },
          body: JSON.stringify({
            model: config.model,
            temperature: 0,
            response_format: { type: "json_object" },
            messages: [
              { role: "system", content: systemPrompt(locale) },
              { role: "user", content: `Passages:\n\n${context}\n\nQuestion: ${question}` },
            ],
          }),
          signal: AbortSignal.timeout(config.timeoutMs),
        });
      } catch (error) {
        throw new RetrievalError("RETRIEVAL_GENERATION_FAILED", "answer request failed", {
          cause: error,
        });
      }
      if (!response.ok) {
        const body = (await response.text().catch(() => "")).slice(0, 200);
        throw new RetrievalError(
          "RETRIEVAL_GENERATION_FAILED",
          `answer request failed: ${response.status} ${body}`,
        );
      }
      const json = (await response.json()) as ChatCompletionResponse;
      const content = json.choices?.[0]?.message?.content;
      if (!content) return null;
      const parsed = parseAnswer(content);
      if (!parsed) return null;
      return { ...parsed, source: "model" };
    },
  };
}
