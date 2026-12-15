import { describe, expect, it } from "bun:test";
import { ageInDays, parseInstant } from "../src/risk/instant";

describe("parseInstant", () => {
  it("reads a zone-less ISO string as UTC, matching the velocity module", () => {
    expect(parseInstant("2026-06-15T12:00:00").toISOString()).toBe("2026-06-15T12:00:00.000Z");
    expect(parseInstant("2026-06-15 12:00:00").toISOString()).toBe("2026-06-15T12:00:00.000Z");
    expect(parseInstant("2026-06-15").toISOString()).toBe("2026-06-15T00:00:00.000Z");
  });

  it("honours an explicit offset and copies Dates", () => {
    expect(parseInstant("2026-06-15T14:00:00+02:00").toISOString()).toBe(
      "2026-06-15T12:00:00.000Z",
    );
    const date = new Date("2026-06-15T12:00:00Z");
    const parsed = parseInstant(date);
    expect(parsed.toISOString()).toBe(date.toISOString());
    expect(parsed).not.toBe(date);
  });

  it("rejects invalid input", () => {
    expect(() => parseInstant("not a date")).toThrow();
    expect(() => parseInstant("")).toThrow();
    expect(() => parseInstant(new Date(Number.NaN))).toThrow();
  });
});

describe("ageInDays", () => {
  it("floors whole days and clamps future timestamps at zero", () => {
    expect(ageInDays("2026-06-01T00:00:00Z", "2026-06-08T00:00:00Z")).toBe(7);
    expect(ageInDays("2026-06-01T00:00:00Z", "2026-06-08T12:00:00Z")).toBe(7);
    expect(ageInDays("2026-06-10T00:00:00Z", "2026-06-08T00:00:00Z")).toBe(-2);
  });
});
