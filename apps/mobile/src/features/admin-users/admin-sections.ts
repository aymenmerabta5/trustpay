/** Pure section model for the admin console: ids and deep-link parsing. */

export const ADMIN_SECTIONS = [
  "users",
  "fraud",
  "analyst",
  "rules",
  "disputes",
  "lab",
  "metrics",
  "audit",
] as const;

export type AdminSection = (typeof ADMIN_SECTIONS)[number];

/**
 * Accepted `?section=` values. Canonical ids plus the web admin paths
 * (`/admin/risk-rules` maps to the `rules` tab).
 */
const SECTION_ALIASES: Readonly<Record<string, AdminSection>> = {
  users: "users",
  fraud: "fraud",
  analyst: "analyst",
  rules: "rules",
  "risk-rules": "rules",
  disputes: "disputes",
  lab: "lab",
  metrics: "metrics",
  audit: "audit",
  "admin-fraud": "fraud",
  "admin-risk-rules": "rules",
  "admin-disputes": "disputes",
  "admin-lab": "lab",
  "admin-metrics": "metrics",
  "admin-audit": "audit",
};

export function isAdminSection(value: string): value is AdminSection {
  return (ADMIN_SECTIONS as readonly string[]).includes(value);
}

/** Normalizes a route search param (string or repeated values) to a section. */
export function adminSectionFromParam(value: string | string[] | undefined): AdminSection | null {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw) return null;
  return SECTION_ALIASES[raw.trim().toLowerCase()] ?? null;
}
