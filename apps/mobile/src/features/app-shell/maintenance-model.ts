/**
 * Marker rendered only by the web maintenance page
 * (`apps/web/src/app/maintenance/page.tsx`): the administrator access form.
 * It is locale-independent, so the probe works for every catalog language.
 */
export const MAINTENANCE_PAGE_MARKER = 'action="/maintenance/access"';

export interface MaintenanceProbe {
  status: number;
  /** Next's rewrite header when the web proxy serves the maintenance page. */
  rewrite: string | null;
  /** Response body, when one was read. */
  body?: string | null;
}

/**
 * Interpret a probe of the application origin. During maintenance the web
 * proxy rewrites every non-exempt page to `/maintenance`; otherwise the origin
 * answers normally (for `/dashboard` that is an auth redirect when signed out).
 */
export function isMaintenanceProbe(probe: MaintenanceProbe): boolean {
  if (probe.rewrite) return probe.rewrite.includes("/maintenance");
  if (probe.status >= 300 && probe.status < 400) return false;
  return typeof probe.body === "string" && probe.body.includes(MAINTENANCE_PAGE_MARKER);
}

/**
 * The gate hides the app only while maintenance is confirmed and the user
 * cannot bypass it. Administrators keep access, mirroring the web bypass.
 */
export function shouldShowMaintenanceGate(input: { enabled: boolean; isAdmin: boolean }): boolean {
  return input.enabled && !input.isAdmin;
}
