export { designSystemContract, designSystemContractVersion } from "./contract";
export type { DesignSystemContract } from "./contract";
export { cn } from "./lib/utils";

/**
 * TrustPay brand palette (additive). CSS custom properties `--brand`,
 * `--brand-foreground`, and `--brand-soft` in `styles/theme.css` are the
 * source of truth for UI surfaces (light and dark); these hex values mirror
 * the light `--brand` for contexts that need a static color (manifest,
 * Open Graph image, viewport theme colors).
 */
export const trustPayBrand = {
  name: "TrustPay",
  shortName: "TrustPay",
  description: "Simulated payments platform — no real money.",
  primaryHex: "#0e7c86",
  primaryForegroundHex: "#ffffff",
} as const;

export const componentRegistryPath = "./component-registry.json";
export const themePath = "./styles/theme.css";
