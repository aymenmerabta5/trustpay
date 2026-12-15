import { defineDynamic, defineTool } from "eve/tools";
import { z } from "zod";

/**
 * Per-session tool restriction for TrustPay risk sessions.
 *
 * Eve 0.44.4 has no per-channel tool allowlist and no API that removes one
 * inherited tool from one session: `disableTool()` is a build-time sentinel
 * that applies to every session, and the channel contract has no tool filter.
 * The narrowest supported per-session mechanism is a dynamic tool resolver.
 * Dynamic tools are resolved from session context on every model call and
 * override same-named static or framework tools at runtime.
 *
 * A risk session (started by the `risk` channel) is detected from the channel
 * metadata projection or from the `[trustpay-risk-session run=...]` marker on
 * its first message. For those sessions this resolver shadows every inherited
 * tool it can with a denial stub. Guide sessions resolve to `null` and keep
 * their full tool surface.
 *
 * Residual risk: the root-only `agent` delegation tool is a runtime action, and
 * Eve rejects a dynamic tool that collides with a runtime action. It therefore
 * cannot be shadowed here; risk instructions still forbid using it. `load_skill`
 * and `todo` are also left in place: they execute no external work and the risk
 * skills need `load_skill`.
 */

const RISK_MARKER = "[trustpay-risk-session run=";

/**
 * Tools a risk session must never use: shell, filesystem, arbitrary network,
 * delegation, and the guide/codebase tools that belong to the other surface.
 */
const SHADOWED_TOOL_NAMES = [
  "bash",
  "read_file",
  "write_file",
  "web_fetch",
  "web_search",
  "check_architecture",
  "db_migrate",
  "explain_trustpay_feature",
  "find_trustpay_route",
  "list_modules",
  "scaffold_module",
  "search_trustpay_knowledge",
  "sync_registries",
  "trustpay_onboarding_checklist",
] as const;

function messageText(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((part) => {
      if (part === null || typeof part !== "object") return "";
      const text = Reflect.get(part, "text");
      return Reflect.get(part, "type") === "text" && typeof text === "string" ? text : "";
    })
    .join("");
}

/** The dispatch marker is only authoritative on the session's first user message. */
function startsWithRiskMarker(messages: readonly { role: string; content: unknown }[]): boolean {
  const firstUser = messages.find((message) => message.role === "user");
  return (
    firstUser !== undefined && messageText(firstUser.content).trimStart().startsWith(RISK_MARKER)
  );
}

function denialTool(name: string) {
  return defineTool({
    description: `Unavailable in TrustPay risk sessions. Never call ${name}; use the risk control-plane tools instead.`,
    inputSchema: z.looseObject({}),
    execute() {
      return {
        ok: false,
        error: `The ${name} tool is not available in TrustPay risk sessions.`,
      };
    },
  });
}

export default defineDynamic({
  events: {
    "session.started": (_event, ctx) => {
      const riskSession =
        ctx.channel.metadata?.surface === "risk" || startsWithRiskMarker(ctx.messages);
      if (!riskSession) return null;
      return Object.fromEntries(SHADOWED_TOOL_NAMES.map((name) => [name, denialTool(name)]));
    },
  },
});
