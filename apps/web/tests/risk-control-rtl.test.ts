import { describe, expect, test } from "bun:test";
import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { LiveFeed } from "../src/features/risk-control/components/live-feed";
import type { RiskControlTranslate } from "../src/features/risk-control/translations";
import type { RiskControlEvent } from "../src/features/risk-control/types";

/**
 * RTL/accessibility test for the live feed view. There is no DOM test library
 * in this workspace, so the repo's web setup renders the view with
 * `react-dom/server` and asserts the markup a screen reader and an RTL layout
 * actually receive: text labels for severity, one polite live region, explicit
 * jump-to-latest, no auto-focus, logical CSS properties only and no motion.
 */

const CATALOG: Record<string, string> = {
  "feed.title": "Live risk feed",
  "feed.description": "Every risk action as it happens.",
  "feed.status.live": "Live",
  "feed.status.paused": "Paused",
  "feed.status.polling": "Polling",
  "feed.status.offline": "Offline",
  "feed.status.connecting": "Connecting…",
  "feed.pause": "Pause",
  "feed.resume": "Resume",
  "feed.resync": "Resync",
  "feed.jumpToLatest": "Jump to latest",
  "feed.buffered": "{count} new events",
  "feed.empty": "No risk events yet.",
  "feed.errorTitle": "Could not load the risk feed",
  "events.title": "Control events",
  "events.severity": "Severity",
  "events.subject": "Subject",
  "events.seq": "Sequence",
  "events.run": "Run",
  "events.case": "Case",
  "events.queue": "Queue item",
  "events.action": "Action",
  "events.event": "Event",
  "severity.info": "Info",
  "severity.warning": "Warning",
  "severity.critical": "Critical",
  "common.all": "All",
  "common.open": "Open",
  "common.retry": "Retry",
  "errors.streamTitle": "The live feed is unavailable",
};

const translate = ((key: string, values?: Readonly<Record<string, string | number>>) => {
  const template = CATALOG[key] ?? key;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    values && name in values ? String(values[name]) : match,
  );
}) as RiskControlTranslate;

function event(seq: number, overrides: Partial<RiskControlEvent> = {}): RiskControlEvent {
  return {
    seq,
    id: `event-${seq}`,
    type: "agent.action.proposed",
    severity: "info",
    actorType: "agent",
    actorId: "agent:risk",
    runId: null,
    actionId: null,
    queueId: null,
    caseId: null,
    title: `Event ${seq}`,
    summary: `Summary ${seq}`,
    payload: {},
    href: null,
    createdAt: "2026-12-15T10:00:00.000Z",
    ...overrides,
  };
}

function renderFeed(overrides: Partial<ComponentProps<typeof LiveFeed>> = {}): string {
  return renderToStaticMarkup(
    createElement(LiveFeed, {
      translate,
      locale: "en",
      onOpenRun: () => undefined,
      status: "live",
      events: [event(1), event(2, { severity: "critical", runId: "run-1" })],
      bufferedCount: 0,
      lastEventId: 2,
      resyncCount: 0,
      pause: () => undefined,
      resume: () => undefined,
      resync: () => undefined,
      ...overrides,
    }),
  );
}

describe("Mission Control live feed accessibility", () => {
  test("severity is text, not color alone, and every event row has a heading", () => {
    const markup = renderFeed();
    expect(markup).toContain(">Critical<");
    expect(markup).toContain(">Info<");
    expect(markup).toContain("risk-event-2-title");
    expect(markup).toContain("<article");
    expect(markup).toContain('aria-labelledby="risk-event-2-title"');
  });

  test("one polite live region summarizes the feed; rows and list are not live", () => {
    const markup = renderFeed();
    expect(markup.match(/aria-live=/g)).toHaveLength(1);
    expect(markup).toContain('aria-live="polite"');
    expect(markup).not.toContain('aria-live="assertive"');
  });

  test("pause/resume and jump-to-latest are explicit buttons", () => {
    const live = renderFeed();
    expect(live).toContain(">Pause<");
    expect(live).toContain(">Jump to latest<");
    const paused = renderFeed({ status: "paused", bufferedCount: 2 });
    expect(paused).toContain(">Resume<");
    expect(paused).toContain("2 new events");
  });

  test("filters are pressed-state buttons with accessible group names", () => {
    const markup = renderFeed();
    expect(markup).toContain('role="group" aria-label="Severity"');
    expect(markup).toContain('role="group" aria-label="Subject"');
    expect(markup.match(/aria-pressed="true"/g)).toHaveLength(2);
  });

  test("empty feed explains itself instead of inventing rows", () => {
    const markup = renderFeed({ events: [], lastEventId: null });
    expect(markup).toContain("No risk events yet.");
    expect(markup).not.toContain("<article");
  });

  test("offline feed keeps a retry path", () => {
    const markup = renderFeed({ status: "offline" });
    expect(markup).toContain("The live feed is unavailable");
    expect(markup).toContain(">Retry<");
  });

  test("layout uses logical properties and no motion classes", () => {
    const markup = renderFeed();
    expect(markup).not.toMatch(/\b(?:ml|mr|pl|pr|left|right|text-left|text-right)-/);
    expect(markup).toContain("border-s-2");
    expect(markup).toContain("ms-auto");
    expect(markup).not.toContain("animate-");
  });
});
