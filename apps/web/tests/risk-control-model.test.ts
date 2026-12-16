import { afterAll, describe, expect, mock, test } from "bun:test";
import {
  canApprove,
  canRevoke,
  caseCapabilities,
  compareEventsBySeverity,
  controlStatePatchFromForm,
  dispositionLabelKey,
  EMPTY_CONTROL_STATE_FORM,
  eventSubject,
  eventSubjectKey,
  finalLabelKey,
  formatMinorAmount,
  groupEventsBySubject,
  initialRiskFeedState,
  normalizeIsoInstant,
  parseReasonCodes,
  parseRiskControlEvent,
  parseWholeNumber,
  queueDecisionLabelKey,
  queueStatusLabelKey,
  queueStatusTone,
  recommendedActionLabelKey,
  relativeTimeCount,
  relativeTimeLabelKey,
  RISK_FEED_MAX_EVENTS,
  riskFeedReducer,
  riskFeedStatus,
  severityRank,
  sortNextActions,
  tabMessageKey,
  tier3ScopeFromForm,
} from "../src/features/risk-control/model";
import type {
  RiskAgentAction,
  RiskControlEvent,
  RiskNextAction,
} from "../src/features/risk-control/types";
import type { Tier3SweepFormValues } from "../src/features/risk-control/schema";

/**
 * Pure Mission Control model tests: the conservative approval/revocation
 * projection, deterministic ordering/grouping, label selection and formatting.
 * Every clock is an argument; nothing here touches React, the network or a DB.
 */

const NOW = new Date("2026-12-15T12:00:00.000Z");
const FUTURE = "2026-12-15T13:00:00.000Z";
const PAST = "2026-12-15T11:00:00.000Z";

type ApprovableAction = Pick<
  RiskAgentAction,
  "status" | "riskLevel" | "approvedBy" | "deniedAt" | "executedAt" | "revokedAt" | "expiresAt"
>;

function approvable(overrides: Partial<ApprovableAction> = {}): ApprovableAction {
  return {
    status: "proposed",
    riskLevel: "low",
    approvedBy: null,
    deniedAt: null,
    executedAt: null,
    revokedAt: null,
    expiresAt: FUTURE,
    ...overrides,
  };
}

type RevocableAction = Pick<
  RiskAgentAction,
  "status" | "reversibility" | "revokedAt" | "compensationActionId"
>;

function revocable(overrides: Partial<RevocableAction> = {}): RevocableAction {
  return {
    status: "executed",
    reversibility: "reversible",
    revokedAt: null,
    compensationActionId: null,
    ...overrides,
  };
}

let eventCounter = 0;

function controlEvent(overrides: Partial<RiskControlEvent> = {}): RiskControlEvent {
  eventCounter += 1;
  return {
    seq: eventCounter,
    id: `event-${eventCounter}`,
    type: "agent.run.updated",
    severity: "info",
    actorType: "system",
    actorId: "system:test",
    runId: null,
    actionId: null,
    queueId: null,
    caseId: null,
    title: `Event ${eventCounter}`,
    summary: "",
    payload: {},
    href: null,
    createdAt: "2026-12-15T10:00:00.000Z",
    ...overrides,
  };
}

function nextAction(overrides: Partial<RiskNextAction> = {}): RiskNextAction {
  return {
    id: "next-1",
    kind: "approval",
    priority: 10,
    title: "Review approval",
    summary: "A proposed action waits for a human.",
    href: null,
    subjectType: null,
    subjectId: null,
    runId: null,
    actionId: null,
    queueId: null,
    caseId: null,
    dueAt: null,
    createdAt: "2026-12-15T10:00:00.000Z",
    ...overrides,
  };
}

function sweepValues(overrides: Partial<Tier3SweepFormValues> = {}): Tier3SweepFormValues {
  return {
    windowStart: "",
    windowEnd: "",
    entityType: "",
    status: "",
    reason: "",
    ...overrides,
  };
}

describe("risk-control approval projection", () => {
  test("four-eyes roles: analysts may start low/medium, only admins may start high/critical", () => {
    expect(canApprove(approvable(), "analyst")).toBe(true);
    expect(canApprove(approvable({ riskLevel: "medium" }), "analyst")).toBe(true);
    expect(canApprove(approvable({ riskLevel: "high" }), "analyst")).toBe(false);
    expect(canApprove(approvable({ riskLevel: "high" }), "admin")).toBe(true);
    expect(canApprove(approvable({ riskLevel: "critical" }), "admin")).toBe(true);
    expect(canApprove(approvable({ riskLevel: "critical" }), "superAdmin")).toBe(true);
  });

  test("unknown role, decided action or expired window cannot approve", () => {
    expect(canApprove(approvable(), null)).toBe(false);
    expect(canApprove(approvable({ status: "approved" }), "admin")).toBe(false);
    expect(canApprove(approvable({ approvedBy: "user-2" }), "admin")).toBe(false);
    expect(canApprove(approvable({ deniedAt: PAST }), "admin")).toBe(false);
    expect(canApprove(approvable({ executedAt: PAST }), "admin")).toBe(false);
    expect(canApprove(approvable({ revokedAt: PAST }), "admin")).toBe(false);
    expect(canApprove(approvable({ expiresAt: PAST }), "admin", NOW)).toBe(false);
    // Without an explicit clock the expiry stays a server check.
    expect(canApprove(approvable({ expiresAt: PAST }), "admin")).toBe(true);
  });

  test("revoke only for an executed, undoable, not-yet-undone action", () => {
    expect(canRevoke(revocable())).toBe(true);
    expect(canRevoke(revocable({ reversibility: "compensable" }))).toBe(true);
    expect(canRevoke(revocable({ reversibility: "irreversible" }))).toBe(false);
    expect(canRevoke(revocable({ status: "proposed" }))).toBe(false);
    expect(canRevoke(revocable({ revokedAt: PAST }))).toBe(false);
    expect(canRevoke(revocable({ compensationActionId: "compensation-1" }))).toBe(false);
  });
});

describe("risk-control deterministic ordering", () => {
  test("next actions sort by priority, kind order, age and id", () => {
    const sorted = sortNextActions([
      nextAction({ id: "b", priority: 20, kind: "sla_overdue" }),
      nextAction({ id: "a", priority: 10, kind: "sla_overdue" }),
      nextAction({ id: "c", priority: 20, kind: "approval" }),
      nextAction({
        id: "old",
        priority: 30,
        kind: "failed_run",
        createdAt: "2026-12-15T09:00:00.000Z",
      }),
      nextAction({
        id: "new",
        priority: 30,
        kind: "failed_run",
        createdAt: "2026-12-15T10:00:00.000Z",
      }),
      nextAction({ id: "z", priority: 40, kind: "drift_alert" }),
      nextAction({ id: "y", priority: 40, kind: "drift_alert" }),
    ]);
    expect(sorted.map((item) => item.id)).toEqual(["a", "c", "b", "old", "new", "y", "z"]);
  });

  test("events group by their strongest subject and newest group first", () => {
    const runEvent = controlEvent({ seq: 2, runId: "run-1", caseId: "case-1" });
    const caseEvent = controlEvent({ seq: 3, caseId: "case-1" });
    const queueEvent = controlEvent({ seq: 5, queueId: "queue-1" });
    const actionEvent = controlEvent({ seq: 4, actionId: "action-1" });
    const bareEvent = controlEvent({ seq: 1 });
    const groups = groupEventsBySubject([bareEvent, runEvent, caseEvent, queueEvent, actionEvent]);
    expect(groups.map((group) => group.key)).toEqual([
      "queue:queue-1",
      "action:action-1",
      "case:case-1",
      "run:run-1",
      "event:" + bareEvent.id,
    ]);
    expect(groups.find((group) => group.key === "run:run-1")?.events).toEqual([runEvent]);
    expect(eventSubject(runEvent)).toEqual({ type: "run", id: "run-1" });
    expect(eventSubjectKey(caseEvent)).toBe("case:case-1");
  });

  test("severity ranks critical first and keeps the newest event within a rank", () => {
    expect(severityRank("critical")).toBeLessThan(severityRank("warning"));
    expect(severityRank("warning")).toBeLessThan(severityRank("info"));
    const older = controlEvent({ seq: 1, severity: "critical" });
    const newer = controlEvent({ seq: 9, severity: "critical" });
    expect(compareEventsBySeverity(older, newer)).toBeGreaterThan(0);
    expect(
      [controlEvent({ severity: "info" }), older, newer].sort(compareEventsBySeverity)[0]?.seq,
    ).toBe(9);
  });
});

describe("risk-control formatting and form mapping", () => {
  test("DZD minor units format as currency and whole numbers reject junk", () => {
    expect(formatMinorAmount(450_000)).toContain("4,500");
    expect(formatMinorAmount(Number.NaN)).toBe("—");
    expect(parseWholeNumber(" 42 ")).toBe(42);
    expect(parseWholeNumber("007")).toBe(7);
    expect(parseWholeNumber("-1")).toBeNull();
    expect(parseWholeNumber("abc")).toBeNull();
  });

  test("control form maps only valid numbers and always carries the switches", () => {
    const patch = controlStatePatchFromForm({
      ...EMPTY_CONTROL_STATE_FORM,
      agentsEnabled: false,
      maxConcurrentRuns: "3",
      maxRunsPerHour: "oops",
      dailyBudgetMinor: "1200",
      reason: "incident",
    });
    expect(patch).toMatchObject({
      agentsEnabled: false,
      maxConcurrentRuns: 3,
      dailyBudgetMinor: 1200,
    });
    expect(patch.maxRunsPerHour).toBeUndefined();
  });

  test("Tier 3 scope drops empty filters and ISO normalization rejects junk", () => {
    expect(tier3ScopeFromForm(sweepValues())).toEqual({});
    expect(tier3ScopeFromForm(sweepValues({ entityType: "merchant", status: "pending" }))).toEqual({
      entityTypes: ["merchant"],
      statuses: ["pending"],
    });
    expect(normalizeIsoInstant(" 2026-12-15T10:00:00Z ")).toBe("2026-12-15T10:00:00.000Z");
    expect(normalizeIsoInstant("not-a-date")).toBeNull();
  });

  test("relative time and tab labels pick stable message keys", () => {
    const justNow = "2026-12-15T11:59:30.000Z";
    const fiveMinutes = "2026-12-15T11:55:00.000Z";
    const threeHours = "2026-12-15T09:00:00.000Z";
    const twoDays = "2026-12-13T12:00:00.000Z";
    expect(relativeTimeLabelKey(justNow, NOW)).toBe("time.justNow");
    expect(relativeTimeCount(justNow, NOW)).toBe(0);
    expect(relativeTimeLabelKey(fiveMinutes, NOW)).toBe("time.minutesAgo");
    expect(relativeTimeCount(fiveMinutes, NOW)).toBe(5);
    expect(relativeTimeLabelKey(threeHours, NOW)).toBe("time.hoursAgo");
    expect(relativeTimeCount(threeHours, NOW)).toBe(3);
    expect(relativeTimeLabelKey(twoDays, NOW)).toBe("time.daysAgo");
    expect(relativeTimeCount(twoDays, NOW)).toBe(2);
    expect(tabMessageKey("approvals")).toBe("tabs.approvals");
    expect(tabMessageKey("cases")).toBe("tabs.cases");
  });
});

describe("risk-control analyst cases", () => {
  test("case capabilities mirror the queue RBAC projection", () => {
    expect(caseCapabilities("analyst")).toEqual({
      canDecide: true,
      canOverride: false,
      canReadDecisionLog: false,
      canRequestTier2: true,
    });
    expect(caseCapabilities("admin")).toEqual({
      canDecide: true,
      canOverride: true,
      canReadDecisionLog: true,
      canRequestTier2: true,
    });
    // Readers cannot act; an unknown session defers to the server.
    expect(caseCapabilities("auditor").canDecide).toBe(false);
    expect(caseCapabilities("auditor").canOverride).toBe(false);
    expect(caseCapabilities("viewer").canRequestTier2).toBe(false);
    expect(caseCapabilities(null).canOverride).toBe(true);
  });

  test("reason codes are trimmed, split and dropped when empty", () => {
    expect(parseReasonCodes(" structuring , velocity ")).toEqual(["structuring", "velocity"]);
    expect(parseReasonCodes("")).toBeUndefined();
    expect(parseReasonCodes(" , ")).toBeUndefined();
  });

  test("queue vocabulary maps to stable message keys with honest fallbacks", () => {
    expect(queueStatusLabelKey("pending")).toBe("queueStatus.pending");
    expect(queueStatusLabelKey("in_review")).toBe("queueStatus.in_review");
    expect(queueStatusLabelKey("decided")).toBe("queueStatus.decided");
    expect(queueStatusLabelKey("escalated")).toBe("queueStatus.escalated");
    expect(queueStatusLabelKey("expired")).toBe("queueStatus.expired");
    expect(queueStatusLabelKey("mystery")).toBe("queueStatus.unknown");
    expect(queueStatusTone("pending")).toBe("warning");
    expect(queueStatusTone("decided")).toBe("success");
    expect(queueStatusTone("escalated")).toBe("danger");
    expect(queueDecisionLabelKey("block")).toBe("queueDecision.block");
    expect(queueDecisionLabelKey("mystery")).toBe("queueDecision.unknown");
    expect(recommendedActionLabelKey("hold")).toBe("recommendedAction.hold");
    expect(recommendedActionLabelKey(null)).toBe("recommendedAction.unknown");
    expect(dispositionLabelKey("confirmed_fraud")).toBe("disposition.confirmed_fraud");
    expect(dispositionLabelKey(null)).toBeNull();
    expect(finalLabelKey(1)).toBe("finalLabel.confirmed");
    expect(finalLabelKey(0)).toBe("finalLabel.legitimate");
    expect(finalLabelKey(null)).toBe("finalLabel.open");
  });
});

// --- Live feed model ------------------------------------------------------
// There is no React hook-render harness in this suite (bun:test only, no DOM
// or testing library), so pause/resume/resync and the polling fallback status
// are covered through the pure reducer and the status projection that the
// `useLiveFeed` orchestration composes.

describe("risk-control live feed reducer", () => {
  test("accepts each seq once and drops repeated or older events", () => {
    let state = initialRiskFeedState();
    state = riskFeedReducer(state, { type: "event", event: controlEvent({ seq: 5 }) });
    state = riskFeedReducer(state, { type: "event", event: controlEvent({ seq: 5 }) });
    state = riskFeedReducer(state, { type: "event", event: controlEvent({ seq: 4 }) });
    expect(state.events.map((event) => event.seq)).toEqual([5]);
    expect(state.lastSeq).toBe(5);
    expect(state.lastEventId).toBe(5);
    state = riskFeedReducer(state, { type: "event", event: controlEvent({ seq: 6 }) });
    expect(state.events.map((event) => event.seq)).toEqual([5, 6]);
  });

  test("caps the event window and the pause buffer", () => {
    let state = initialRiskFeedState();
    for (let seq = 0; seq < RISK_FEED_MAX_EVENTS + 5; seq += 1) {
      state = riskFeedReducer(state, { type: "event", event: controlEvent({ seq }) });
    }
    expect(state.events).toHaveLength(RISK_FEED_MAX_EVENTS);
    expect(state.events[0]?.seq).toBe(5);
    expect(state.events.at(-1)?.seq).toBe(RISK_FEED_MAX_EVENTS + 4);

    let paused = riskFeedReducer(initialRiskFeedState(), { type: "pause" });
    for (let seq = 0; seq < RISK_FEED_MAX_EVENTS + 3; seq += 1) {
      paused = riskFeedReducer(paused, { type: "event", event: controlEvent({ seq }) });
    }
    expect(paused.events).toHaveLength(0);
    expect(paused.buffer).toHaveLength(RISK_FEED_MAX_EVENTS);
  });

  test("pause buffers without dropping and resume flushes in order", () => {
    let state = initialRiskFeedState(7);
    state = riskFeedReducer(state, { type: "event", event: controlEvent({ seq: 8 }) });
    state = riskFeedReducer(state, { type: "pause" });
    state = riskFeedReducer(state, { type: "event", event: controlEvent({ seq: 9 }) });
    state = riskFeedReducer(state, { type: "event", event: controlEvent({ seq: 10 }) });
    expect(state.events.map((event) => event.seq)).toEqual([8]);
    expect(state.buffer.map((event) => event.seq)).toEqual([9, 10]);
    expect(state.lastEventId).toBe(10);
    state = riskFeedReducer(state, { type: "resume" });
    expect(state.events.map((event) => event.seq)).toEqual([8, 9, 10]);
    expect(state.buffer).toHaveLength(0);
    expect(state.paused).toBe(false);
  });

  test("resync drops the window and cursor but keeps the resync count", () => {
    let state = initialRiskFeedState(3);
    state = riskFeedReducer(state, { type: "event", event: controlEvent({ seq: 4 }) });
    state = riskFeedReducer(state, { type: "pause" });
    state = riskFeedReducer(state, { type: "event", event: controlEvent({ seq: 5 }) });
    state = riskFeedReducer(state, { type: "resync" });
    expect(state.events).toHaveLength(0);
    expect(state.buffer).toHaveLength(0);
    expect(state.lastEventId).toBeNull();
    expect(state.lastSeq).toBe(-1);
    expect(state.paused).toBe(false);
    expect(state.resyncCount).toBe(1);
  });
});

describe("risk-control live feed wire parser", () => {
  test("accepts the redacted DTO and rejects malformed frames", () => {
    const valid = controlEvent({ seq: 12 });
    expect(parseRiskControlEvent(JSON.stringify(valid))?.seq).toBe(12);
    expect(parseRiskControlEvent("not-json")).toBeNull();
    expect(parseRiskControlEvent("[]")).toBeNull();
    expect(parseRiskControlEvent(JSON.stringify({ ...valid, seq: -1 }))).toBeNull();
    expect(parseRiskControlEvent(JSON.stringify({ ...valid, seq: 1.5 }))).toBeNull();
    expect(parseRiskControlEvent(JSON.stringify({ ...valid, id: "" }))).toBeNull();
    expect(parseRiskControlEvent(JSON.stringify({ ...valid, severity: "debug" }))).toBeNull();
    expect(parseRiskControlEvent(JSON.stringify({ ...valid, title: undefined }))).toBeNull();
  });
});

describe("risk-control live feed status", () => {
  test("projects transport, pause and error into one badge status", () => {
    const base = {
      enabled: true,
      paused: false,
      polling: false,
      pollingError: false,
      connected: true,
    };
    expect(riskFeedStatus(base)).toBe("live");
    expect(riskFeedStatus({ ...base, connected: false })).toBe("connecting");
    expect(riskFeedStatus({ ...base, polling: true })).toBe("polling");
    expect(riskFeedStatus({ ...base, polling: true, pollingError: true })).toBe("offline");
    expect(riskFeedStatus({ ...base, paused: true })).toBe("paused");
    expect(riskFeedStatus({ ...base, enabled: false })).toBe("offline");
  });
});

// --- SSE helpers ----------------------------------------------------------
// The pure helpers and the stream loop live beside the route (`stream.ts`),
// not in the route module, because a Next route file may only export handlers
// and route config. Only `server-only` needs a mock in a plain `bun test`.

mock.module("server-only", () => ({}));

const route = await import("../src/app/api/risk/stream/stream");

afterAll(() => {
  mock.restore();
});

function streamEvent(seq: number, overrides: Partial<RiskControlEvent> = {}): RiskControlEvent {
  return controlEvent({ seq, id: `stream-event-${seq}`, ...overrides });
}

const decoder = new TextDecoder();

describe("risk SSE stream", () => {
  test("cursor parsing accepts only non-negative safe integers", () => {
    expect(route.parseAfterCursor("0")).toBe(0);
    expect(route.parseAfterCursor("0042")).toBe(42);
    expect(route.parseAfterCursor(" 7 ")).toBe(7);
    expect(route.parseAfterCursor("-1")).toBeNull();
    expect(route.parseAfterCursor("1.5")).toBeNull();
    expect(route.parseAfterCursor("abc")).toBeNull();
    expect(route.parseAfterCursor("")).toBeNull();
    expect(route.parseAfterCursor(null)).toBeNull();
    expect(route.parseAfterCursor("9007199254740992")).toBeNull();
  });

  test("a cursor older than the oldest retained event requires a resync", () => {
    expect(route.shouldResyncCursor(5, 6)).toBe(true);
    expect(route.shouldResyncCursor(5, 5)).toBe(false);
    expect(route.shouldResyncCursor(5, 4)).toBe(false);
    expect(route.shouldResyncCursor(5, null)).toBe(false);
    expect(route.shouldResyncCursor(0, 10)).toBe(false);
  });

  test("frames carry the seq id, the risk event name and a small projection", () => {
    const event = streamEvent(42, {
      payload: { secret: "not-on-the-wire" },
      actorId: "user-123",
      title: "x".repeat(300),
    });
    const projected = route.projectRiskEvent(event);
    expect(projected).not.toHaveProperty("payload");
    expect(projected).not.toHaveProperty("actorId");
    expect(projected.title).toHaveLength(201);
    const frame = decoder.decode(route.formatRiskEventFrame(event));
    expect(frame.startsWith("id: 42\nevent: risk\ndata: ")).toBe(true);
    expect(frame.endsWith("\n\n")).toBe(true);
    expect(frame).not.toContain("not-on-the-wire");
    expect(frame).not.toContain("user-123");
  });

  test("the loop emits new events once and closes on abort", async () => {
    const controller = new AbortController();
    let calls = 0;
    const source = {
      listEvents: async () => {
        calls += 1;
        return calls === 1 ? { items: [streamEvent(7)] } : { items: [] };
      },
    };
    const stream = route.createRiskEventStream({
      source,
      initialCursor: 0,
      signal: controller.signal,
      pollIntervalMs: 1,
      heartbeatIntervalMs: 60_000,
    });
    const reader = stream.getReader();
    const first = await reader.read();
    expect(first.done).toBe(false);
    expect(decoder.decode(first.value)).toContain("id: 7");
    controller.abort();
    for (let index = 0; index < 100; index += 1) {
      const next = await reader.read();
      if (next.done) break;
    }
    expect(calls).toBeGreaterThan(0);
  });

  test("repeated read failures send resync and close instead of looping forever", async () => {
    const source = {
      listEvents: async (): Promise<{ items: RiskControlEvent[] }> => {
        throw new Error("database unavailable");
      },
    };
    const controller = new AbortController();
    const stream = route.createRiskEventStream({
      source,
      initialCursor: 0,
      signal: controller.signal,
      pollIntervalMs: 1,
      maxConsecutiveFailures: 2,
    });
    const reader = stream.getReader();
    const chunks: string[] = [];
    for (;;) {
      const next = await reader.read();
      if (next.done) break;
      chunks.push(decoder.decode(next.value));
    }
    expect(chunks.join("")).toContain("event: resync");
  });
});
