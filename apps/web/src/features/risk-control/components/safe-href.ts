/**
 * Same-origin app-path guard for server-provided hrefs.
 *
 * Accepts exactly one leading slash. Rejects protocol-relative (`//host`) and
 * backslash-normalized (`/\host`) values, which browsers resolve off-origin.
 */
const SAME_ORIGIN_PATH = /^\/(?![/\\])/;

export function isSameOriginHref(href: string | null | undefined): href is string {
  return typeof href === "string" && SAME_ORIGIN_PATH.test(href);
}
