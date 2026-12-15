import { describe, expect, it } from "bun:test";
import { customerSafetyMessage } from "../src/features/risk/model";

describe("customerSafetyMessage", () => {
  it("extracts a known reason code from raw server text, case-insensitively", () => {
    const message = customerSafetyMessage("rules: rc_new_device, score 0.82", "en");
    expect(message.title).toBe("New device");
    expect(message.body.length).toBeGreaterThan(0);
  });

  it("falls back to the generic cautious message when no code is present", () => {
    const message = customerSafetyMessage("manual review requested", "en");
    expect(message.title).toBe("Check before you pay");
    expect(message.body.length).toBeGreaterThan(0);
    expect(message.body).not.toContain("undefined");
  });

  it("localizes the message to Arabic", () => {
    const message = customerSafetyMessage("RC_SIM_SWAP_PATTERN", "ar");
    expect(message.title).toBe("احتمال تبديل الشريحة");
    expect(message.body.length).toBeGreaterThan(0);
  });
});
