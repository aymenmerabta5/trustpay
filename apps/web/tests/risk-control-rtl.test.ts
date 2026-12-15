import { describe, expect, test } from "bun:test";
import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { LiveFeed } from "../src/features/risk-control/components/live-feed";
import type { RiskControlTranslate } from "../src/features/risk-control/translations";
import type { RiskControlEvent } from "../src/features/risk-control/types";

/**
 * RTL/accessibility test for the live feed view. There is no DOM test library
 * in this workspace, so the repo's web setup renders the view with
 * `react-dom/server` inside an RTL document wrapper and asserts the markup a
 * screen reader and an RTL layout actually receive: Arabic labels from the
 * shipped catalog, one polite live region, explicit jump-to-latest, no
 * auto-focus, logical CSS properties only and no motion.
 */

/** Arabic entries from the feature's own `i18n/ar.json` catalog. */
const AR_CATALOG: Record<string, string> = {
  "feed.title": "بث المخاطر المباشر",
  "feed.description": "كل إجراء مخاطر من المستوى 1 و2 و3 والإجراءات البشرية فور حدوثها.",
  "feed.status.live": "مباشر",
  "feed.status.paused": "متوقف مؤقتًا",
  "feed.status.polling": "استعلام دوري",
  "feed.status.offline": "غير متصل",
  "feed.status.connecting": "جارٍ الاتصال…",
  "feed.pause": "إيقاف مؤقت",
  "feed.resume": "استئناف",
  "feed.resync": "إعادة المزامنة",
  "feed.jumpToLatest": "الانتقال إلى الأحدث",
  "feed.buffered": "{count} أحداث جديدة",
  "feed.empty": "لا توجد أحداث مخاطر بعد.",
  "feed.errorTitle": "تعذر تحميل بث المخاطر",
  "events.title": "أحداث التحكم",
  "events.severity": "الخطورة",
  "events.subject": "الموضوع",
  "events.seq": "التسلسل",
  "events.run": "التشغيل",
  "events.case": "الملف",
  "events.queue": "عنصر القائمة",
  "events.action": "الإجراء",
  "events.event": "الحدث",
  "severity.info": "معلومة",
  "severity.warning": "تحذير",
  "severity.critical": "حرج",
  "common.all": "الكل",
  "common.open": "فتح",
  "common.retry": "إعادة المحاولة",
  "errors.streamTitle": "البث المباشر غير متاح",
};

const translate = ((key: string, values?: Readonly<Record<string, string | number>>) => {
  const template = AR_CATALOG[key] ?? key;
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

/** Render the feed inside the RTL document the Arabic locale actually gets. */
function renderFeed(overrides: Partial<ComponentProps<typeof LiveFeed>> = {}): string {
  return renderToStaticMarkup(
    createElement(
      "div",
      { dir: "rtl", lang: "ar" },
      createElement(LiveFeed, {
        translate,
        locale: "ar",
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
    ),
  );
}

describe("Mission Control live feed accessibility (Arabic RTL)", () => {
  test("renders inside an RTL Arabic document", () => {
    const markup = renderFeed();
    expect(markup.startsWith('<div dir="rtl" lang="ar">')).toBe(true);
    // Direction is only overridden for machine tokens, never for layout.
    expect(markup).not.toContain("<article dir=");
    expect(markup).not.toContain("<ul dir=");
    expect(markup).not.toContain("<h3 dir=");
  });

  test("severity is text, not color alone, and every event row has a heading", () => {
    const markup = renderFeed();
    expect(markup).toContain(">حرج<");
    expect(markup).toContain(">معلومة<");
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
    expect(live).toContain(">إيقاف مؤقت<");
    expect(live).toContain(">الانتقال إلى الأحدث<");
    const paused = renderFeed({ status: "paused", bufferedCount: 2 });
    expect(paused).toContain(">استئناف<");
    expect(paused).toContain("2 أحداث جديدة");
  });

  test("filters are pressed-state buttons with accessible group names", () => {
    const markup = renderFeed();
    expect(markup).toContain('role="group" aria-label="الخطورة"');
    expect(markup).toContain('role="group" aria-label="الموضوع"');
    expect(markup.match(/aria-pressed="true"/g)).toHaveLength(2);
  });

  test("empty feed explains the connection state instead of inventing rows", () => {
    const idle = renderFeed({ events: [], lastEventId: null });
    expect(idle).toContain("لا توجد أحداث مخاطر بعد.");
    expect(idle).not.toContain("<article");

    const connecting = renderFeed({ events: [], status: "connecting" });
    expect(connecting).toContain("جارٍ الاتصال…");

    const paused = renderFeed({ events: [], status: "paused", bufferedCount: 3 });
    expect(paused).toContain("متوقف مؤقتًا");
    expect(paused).toContain("3 أحداث جديدة");
  });

  test("offline feed keeps a retry path", () => {
    const markup = renderFeed({ status: "offline" });
    expect(markup).toContain("البث المباشر غير متاح");
    expect(markup).toContain(">إعادة المحاولة<");
  });

  test("layout uses logical properties, no auto-focus and no motion classes", () => {
    const markup = renderFeed();
    expect(markup).not.toMatch(/\b(?:ml|mr|pl|pr|left|right|text-left|text-right)-/);
    expect(markup).toContain("border-s-2");
    expect(markup).toContain("ms-auto");
    expect(markup.toLowerCase()).not.toContain("autofocus");
    expect(markup).not.toContain("animate-");
  });
});
