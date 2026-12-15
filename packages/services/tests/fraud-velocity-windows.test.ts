import { describe, expect, it } from "bun:test";
import {
  DEFAULT_VELOCITY_WINDOWS,
  computePointInTimeVelocity,
  hashEntityId,
  type PaymentEvent,
  type VelocityEntity,
  type VelocitySnapshot,
} from "../src/risk/fraud/velocity-windows";

const T = Date.UTC(2026, 5, 15, 12, 0, 0);
const AS_OF = new Date(T);
const MINUTE = 60_000;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

function at(offsetMs: number): Date {
  return new Date(T + offsetMs);
}

function payment(
  eventId: string,
  occurredAt: Date | string,
  overrides: Partial<PaymentEvent> = {},
): PaymentEvent {
  return { eventId, occurredAt, amountDzd: 100, payerId: "payer-a", ...overrides };
}

function entity(snapshot: VelocitySnapshot, kind: VelocityEntity) {
  const found = snapshot.entities.find((entry) => entry.entity === kind);
  if (!found) throw new Error(`missing entity ${kind}`);
  return found;
}

describe("point-in-time velocity windows", () => {
  it("counts only events strictly before asOf", () => {
    const snapshot = computePointInTimeVelocity(
      [
        payment("before", new Date(T - 1), { deviceId: "device-1" }),
        payment("exact", new Date(T), { deviceId: "device-1" }),
        payment("after", new Date(T + 1), { deviceId: "device-1" }),
      ],
      new Date(T),
      { payerId: "payer-a", deviceId: "device-1" },
    );
    expect(entity(snapshot, "payer").windows["1m"]?.count).toBe(1);
    expect(entity(snapshot, "device").windows["1m"]?.count).toBe(1);
    expect(snapshot.burst.count).toBe(1);
    expect(snapshot.asOf).toBe(new Date(T).toISOString());
  });

  it("uses half-open windows for each configured length", () => {
    const events = [
      payment("e-30s", at(-30_000)),
      payment("e-30m", at(-30 * MINUTE)),
      payment("e-1m-edge", at(-MINUTE)),
      payment("e-2h", at(-2 * HOUR)),
      payment("e-1h-edge", at(-HOUR)),
      payment("e-3d", at(-3 * DAY)),
      payment("e-24h-edge", at(-DAY)),
      payment("e-8d", at(-8 * DAY)),
    ];
    const snapshot = computePointInTimeVelocity(events, AS_OF, { payerId: "payer-a" });
    const payer = entity(snapshot, "payer");
    expect(payer.windows["1m"]).toMatchObject({ count: 1, amountDzd: 100, maxAmountDzd: 100 });
    expect(payer.windows["1h"]?.count).toBe(3);
    expect(payer.windows["24h"]?.count).toBe(5);
    expect(payer.windows["7d"]?.count).toBe(7);
    expect(payer.windows["7d"]?.amountDzd).toBe(700);
    expect(DEFAULT_VELOCITY_WINDOWS.map((spec) => [spec.label, spec.ms])).toEqual([
      ["1m", MINUTE],
      ["1h", HOUR],
      ["24h", DAY],
      ["7d", 7 * DAY],
    ]);
  });

  it("is independent of the input array order", () => {
    const events = [
      payment("e1", at(-50 * MINUTE), {
        amountDzd: 120,
        payerId: "payer-a",
        deviceId: "device-1",
        merchantId: "merchant-1",
        beneficiaryId: "benef-1",
        ip: "ip-1",
        qrId: "qr-1",
      }),
      payment("e2", at(-10 * MINUTE), {
        amountDzd: 80,
        payerId: "payer-b",
        deviceId: "device-1",
        beneficiaryId: "benef-1",
        ip: "ip-2",
      }),
      payment("e3", at(-5 * MINUTE), {
        amountDzd: 200.5,
        payerId: "payer-a",
        deviceId: "device-2",
        ip: "ip-1",
      }),
    ];
    const subject = {
      payerId: "payer-a",
      deviceId: "device-1",
      merchantId: "merchant-1",
      beneficiaryId: "benef-1",
      ip: "ip-1",
      qrId: "qr-1",
    };
    const original = [...events];
    const forward = computePointInTimeVelocity(events, AS_OF, subject);
    const reversed = computePointInTimeVelocity([...events].reverse(), AS_OF, subject);
    const shuffled = computePointInTimeVelocity(
      [events[1]!, events[2]!, events[0]!],
      AS_OF,
      subject,
    );
    expect(reversed).toEqual(forward);
    expect(shuffled).toEqual(forward);
    expect(JSON.stringify(reversed)).toBe(JSON.stringify(forward));
    expect(events).toEqual(original);
  });

  it("hashes identifiers stably and never leaks raw ids into the snapshot", () => {
    expect(hashEntityId("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
    expect(hashEntityId("payer-a")).toBe(hashEntityId("payer-a"));
    expect(hashEntityId("payer-a")).toMatch(/^[a-f0-9]{64}$/);
    expect(hashEntityId("payer-a")).not.toBe(hashEntityId("payer-b"));

    const rawIds = ["payer-a", "payer-b", "device-1", "merchant-1", "benef-1", "ip-1", "qr-1"];
    const snapshot = computePointInTimeVelocity(
      [
        payment("e1", at(-30 * MINUTE), {
          payerId: "payer-a",
          deviceId: "device-1",
          merchantId: "merchant-1",
          beneficiaryId: "benef-1",
          ip: "ip-1",
          qrId: "qr-1",
        }),
        payment("e2", at(-20 * MINUTE), {
          payerId: "payer-b",
          deviceId: "device-1",
          beneficiaryId: "benef-1",
          ip: "ip-1",
        }),
      ],
      AS_OF,
      {
        payerId: "payer-a",
        deviceId: "device-1",
        merchantId: "merchant-1",
        beneficiaryId: "benef-1",
        ip: "ip-1",
        qrId: "qr-1",
      },
    );
    expect(entity(snapshot, "payer").entityIdHash).toBe(hashEntityId("payer-a"));
    const json = JSON.stringify(snapshot);
    for (const rawId of rawIds) expect(json).not.toContain(rawId);
  });

  it("computes mean inter-arrival between sorted events and null below two events", () => {
    const snapshot = computePointInTimeVelocity(
      [
        payment("e-late", at(-5 * MINUTE)),
        payment("e-early", at(-30 * MINUTE)),
        payment("e-middle", at(-20 * MINUTE)),
      ],
      AS_OF,
      { payerId: "payer-a" },
    );
    // Gaps 10m and 15m -> mean 12.5m.
    expect(entity(snapshot, "payer").windows["1h"]?.meanInterArrivalMs).toBe(12.5 * MINUTE);

    const single = computePointInTimeVelocity([payment("e1", at(-MINUTE))], AS_OF, {
      payerId: "payer-a",
    });
    expect(entity(single, "payer").windows["1h"]?.meanInterArrivalMs).toBeNull();
  });

  it("computes the burst shape over the subject payer's last hour", () => {
    const snapshot = computePointInTimeVelocity(
      [
        payment("e1", at(-40 * MINUTE), { amountDzd: 100 }),
        payment("e2", at(-30 * MINUTE), { amountDzd: 200 }),
        payment("e3", at(-10 * MINUTE), { amountDzd: 300 }),
        payment("other-payer", at(-20 * MINUTE), { payerId: "payer-b", amountDzd: 999 }),
        payment("outside", at(-2 * HOUR), { amountDzd: 500 }),
      ],
      AS_OF,
      { payerId: "payer-a" },
    );
    expect(snapshot.burst).toEqual({
      count: 3,
      amountDzd: 600,
      spanMs: 30 * MINUTE,
      medianInterArrivalMs: 15 * MINUTE,
      amountPerMinute: 20,
    });
  });

  it("floors amountPerMinute at one minute for instant bursts", () => {
    const snapshot = computePointInTimeVelocity(
      [payment("e1", at(-10_000), { amountDzd: 30 }), payment("e2", at(-5_000), { amountDzd: 30 })],
      AS_OF,
      { payerId: "payer-a" },
    );
    expect(snapshot.burst.spanMs).toBe(5_000);
    expect(snapshot.burst.medianInterArrivalMs).toBe(5_000);
    expect(snapshot.burst.amountPerMinute).toBe(60);
  });

  it("links shared devices, beneficiaries and IPs across payers", () => {
    const events = [
      payment("e1", at(-50 * MINUTE), {
        payerId: "payer-a",
        deviceId: "device-1",
        beneficiaryId: "benef-1",
        ip: "ip-1",
      }),
      payment("e2", at(-40 * MINUTE), {
        payerId: "payer-b",
        deviceId: "device-1",
        beneficiaryId: "benef-1",
        ip: "ip-1",
      }),
      payment("e3", at(-30 * MINUTE), { payerId: "payer-a", deviceId: "device-1" }),
      payment("e4", at(-20 * MINUTE), { payerId: "payer-c", deviceId: "device-2" }),
      payment("e5", at(-2 * HOUR), { payerId: "payer-c", deviceId: "device-1" }),
      payment("e6", at(-HOUR), { payerId: "payer-d", deviceId: "device-1" }),
    ];
    const snapshot = computePointInTimeVelocity(events, AS_OF, { payerId: "payer-a" });
    expect(
      snapshot.crossEntityLinks.filter((link) => link.kind === "device_across_payers"),
    ).toEqual([
      {
        kind: "device_across_payers",
        sharedIdHash: hashEntityId("device-1"),
        distinctPayers: 2,
        window: "1h",
      },
    ]);
    expect(
      snapshot.crossEntityLinks.filter((link) => link.kind === "beneficiary_across_payers"),
    ).toEqual([
      {
        kind: "beneficiary_across_payers",
        sharedIdHash: hashEntityId("benef-1"),
        distinctPayers: 2,
        window: "1h",
      },
    ]);
    expect(snapshot.crossEntityLinks.filter((link) => link.kind === "ip_across_payers")).toEqual([
      {
        kind: "ip_across_payers",
        sharedIdHash: hashEntityId("ip-1"),
        distinctPayers: 2,
        window: "1h",
      },
    ]);

    const wide = computePointInTimeVelocity(
      events,
      AS_OF,
      { payerId: "payer-a" },
      {
        linkWindow: "24h",
      },
    );
    const device24 = wide.crossEntityLinks.filter((link) => link.kind === "device_across_payers");
    expect(device24).toHaveLength(1);
    expect(device24[0]?.distinctPayers).toBe(4);
    expect(device24[0]?.window).toBe("24h");
  });

  it("excludes a link event exactly at asOf and at the link-window edge", () => {
    const snapshot = computePointInTimeVelocity(
      [
        payment("e1", at(-30 * MINUTE), { payerId: "payer-a", deviceId: "device-1" }),
        payment("e2", at(-20 * MINUTE), { payerId: "payer-b", deviceId: "device-1" }),
        payment("edge", at(-HOUR), { payerId: "payer-c", deviceId: "device-1" }),
        payment("exact", new Date(T), { payerId: "payer-d", deviceId: "device-1" }),
      ],
      AS_OF,
      { payerId: "payer-a" },
    );
    const device = snapshot.crossEntityLinks.filter((link) => link.kind === "device_across_payers");
    expect(device).toHaveLength(1);
    expect(device[0]?.distinctPayers).toBe(2);
  });

  it("omits entities whose subject id is missing", () => {
    const snapshot = computePointInTimeVelocity([], AS_OF, {
      payerId: "payer-a",
      deviceId: null,
      merchantId: undefined,
      beneficiaryId: "",
      ip: null,
      qrId: "qr-1",
    });
    expect(snapshot.entities.map((entry) => entry.entity)).toEqual(["payer", "qr"]);
    expect(Object.keys(entity(snapshot, "payer").windows)).toEqual(["1m", "1h", "24h", "7d"]);

    const none = computePointInTimeVelocity([], AS_OF, { payerId: "" });
    expect(none.entities).toEqual([]);
    expect(none.burst).toEqual({
      count: 0,
      amountDzd: 0,
      spanMs: 0,
      medianInterArrivalMs: null,
      amountPerMinute: 0,
    });
  });

  it("rejects invalid timestamps", () => {
    expect(() => computePointInTimeVelocity([], "not-a-timestamp", { payerId: "p" })).toThrow(
      /valid timestamp/,
    );
    expect(() =>
      computePointInTimeVelocity([payment("e1", "not-a-timestamp")], AS_OF, { payerId: "p" }),
    ).toThrow(/valid timestamp/);
    expect(() => computePointInTimeVelocity([], new Date(Number.NaN), { payerId: "p" })).toThrow(
      /valid timestamp/,
    );
  });

  it("rejects negative and non-finite amounts but accepts zero", () => {
    for (const amountDzd of [-1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() =>
        computePointInTimeVelocity([payment("e1", at(-1), { amountDzd })], AS_OF, {
          payerId: "payer-a",
        }),
      ).toThrow(/amountDzd/);
    }
    const zero = computePointInTimeVelocity([payment("e1", at(-1), { amountDzd: 0 })], AS_OF, {
      payerId: "payer-a",
    });
    expect(entity(zero, "payer").windows["1m"]?.amountDzd).toBe(0);
  });

  it("reads Date, zoned ISO and naive ISO asOf values equivalently", () => {
    const events = [payment("e1", at(-10 * MINUTE))];
    const subject = { payerId: "payer-a" };
    const fromDate = computePointInTimeVelocity(events, new Date(T), subject);
    const fromIso = computePointInTimeVelocity(events, new Date(T).toISOString(), subject);
    const fromNaive = computePointInTimeVelocity(events, "2026-06-15T12:00:00", subject);
    expect(fromIso).toEqual(fromDate);
    expect(fromNaive).toEqual(fromDate);
  });

  it("validates window specs and honours a custom window list", () => {
    const subject = { payerId: "payer-a" };
    expect(() => computePointInTimeVelocity([], AS_OF, subject, { windows: [] })).toThrow(
      /at least one window/,
    );
    expect(() =>
      computePointInTimeVelocity([], AS_OF, subject, { windows: [{ label: "1h", ms: 0 }] }),
    ).toThrow(/invalid duration/);
    expect(() =>
      computePointInTimeVelocity([], AS_OF, subject, {
        windows: [
          { label: "1h", ms: MINUTE },
          { label: "1h", ms: HOUR },
        ],
      }),
    ).toThrow(/duplicate window label/);

    const snapshot = computePointInTimeVelocity([], AS_OF, subject, {
      windows: [{ label: "1m", ms: MINUTE }],
    });
    expect(Object.keys(entity(snapshot, "payer").windows)).toEqual(["1m"]);
  });
});
