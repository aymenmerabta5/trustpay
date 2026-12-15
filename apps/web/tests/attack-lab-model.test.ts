import { describe, expect, test } from "bun:test";
import en from "../src/features/attack-lab/i18n/en.json";
import fr from "../src/features/attack-lab/i18n/fr.json";
import ar from "../src/features/attack-lab/i18n/ar.json";
import {
  DEFENSE_LAYERS,
  eventLayerIds,
  layerCoverage,
  runLayerIds,
  type LabRun,
  type LabRunEvent,
} from "../src/features/attack-lab/model";

let eventCounter = 0;

function event(meta: Record<string, string | number | boolean | null>, kind = "step"): LabRunEvent {
  eventCounter += 1;
  return {
    id: `event-${eventCounter}`,
    labRunId: "run-1",
    kind,
    actorUserId: null,
    message: "",
    meta,
    createdAt: "2026-12-15T12:00:00.000Z",
  };
}

function run(outcome: Record<string, string | number | boolean | null> | null): LabRun {
  return {
    id: "run-1",
    scenario: "qr_adversarial",
    status: "completed",
    targetUserId: null,
    outcome,
    defenseSummary: null,
    startedAt: null,
    completedAt: null,
    createdAt: "2026-12-15T12:00:00.000Z",
  };
}

function flatten(value: unknown, prefix = ""): string[] {
  if (typeof value !== "object" || value === null) return [prefix];
  return Object.entries(value as Record<string, unknown>).flatMap(([key, nested]) =>
    flatten(nested, prefix ? `${prefix}.${key}` : key),
  );
}

describe("attack-lab defense-layer model", () => {
  test("EN/FR/AR fragments share every key and label every catalog layer", () => {
    const reference = new Set(flatten(en));
    for (const [locale, catalog] of [
      ["fr", fr],
      ["ar", ar],
    ] as const) {
      const keys = new Set(flatten(catalog));
      const missing = [...reference].filter((key) => !keys.has(key));
      const extra = [...keys].filter((key) => !reference.has(key));
      expect({ locale, missing, extra }).toEqual({ locale, missing: [], extra: [] });
    }
    const labels = en.lab.layers as Record<string, string>;
    for (const layer of DEFENSE_LAYERS) {
      expect(labels[layer.id]).toBeTruthy();
    }
  });

  test("eventLayerIds prefers the list and falls back to the primary layer", () => {
    expect(eventLayerIds(event({ defenseLayers: "risk_velocity,risk_amount" }))).toEqual([
      "risk_velocity",
      "risk_amount",
    ]);
    expect(eventLayerIds(event({ defenseLayers: null, defenseLayer: "qr_integrity" }))).toEqual([
      "qr_integrity",
    ]);
    expect(eventLayerIds(event({}))).toEqual([]);
  });

  test("coverage separates catches from warnings and counts unattributed stops", () => {
    const report = layerCoverage([
      event({ defenseLayers: "qr_merchant_registry", decision: "blocked" }),
      event({
        defenseLayers: "qr_name_comparison",
        defenseWarnings: "qr_merchant_reputation",
        decision: "blocked",
      }),
      event({ defenseLayers: "qr_source_warning", decision: "allowed" }),
      event({ defenseLayers: "qr_source_warning", decision: "allowed" }),
      event({ defenseLayers: null, decision: "blocked" }),
      event({ defenseLayers: "future_layer", decision: "held" }),
      event({ defenseLayers: "ignored_on_non_step" }, "system"),
    ]);
    expect(report.recorded).toBe(true);
    expect(report.unattributed).toBe(1);
    const registry = report.layers.find((layer) => layer.id === "qr_merchant_registry");
    expect(registry).toMatchObject({ steps: 1, warnings: 0 });
    const source = report.layers.find((layer) => layer.id === "qr_source_warning");
    expect(source).toMatchObject({ steps: 0, warnings: 2 });
    const reputation = report.layers.find((layer) => layer.id === "qr_merchant_reputation");
    expect(reputation).toMatchObject({ steps: 0, warnings: 1 });
    const future = report.layers.find((layer) => layer.id === "future_layer");
    expect(future).toMatchObject({ group: "other", steps: 1, warnings: 0 });
    const idle = report.layers.find((layer) => layer.id === "risk_velocity");
    expect(idle).toMatchObject({ steps: 0, warnings: 0 });
  });

  test("coverage marks pre-attribution runs as not recorded", () => {
    expect(
      layerCoverage([event({ decision: "blocked", ruleCode: "velocity_hold" })]).recorded,
    ).toBe(false);
    expect(layerCoverage([]).recorded).toBe(false);
    expect(layerCoverage([event({ defenseLayers: null, decision: "allowed" })]).recorded).toBe(
      true,
    );
  });

  test("runLayerIds reads the verdict aggregate and tolerates old runs", () => {
    expect(runLayerIds(run({ layersFired: "qr_name_comparison,qr_merchant_registry" }))).toEqual([
      "qr_name_comparison",
      "qr_merchant_registry",
    ]);
    expect(runLayerIds(run({ verdict: "stopped" }))).toEqual([]);
    expect(runLayerIds(run(null))).toEqual([]);
    expect(runLayerIds(null)).toEqual([]);
  });
});
