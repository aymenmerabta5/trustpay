import type { RiskControlTranslate } from "../translations";
import type { RiskLiveFeedStatus } from "../use-live-feed";

/**
 * Empty-state copy for the live feed. Pause is a reader state, not a
 * connection state: while paused the feed says so (and how much is buffered)
 * instead of claiming there are no events.
 */
export function feedEmptyText(
  status: RiskLiveFeedStatus,
  bufferedCount: number,
  translate: RiskControlTranslate,
): string {
  switch (status) {
    case "paused":
      return bufferedCount > 0
        ? `${translate("feed.status.paused")} · ${translate("feed.buffered", { count: bufferedCount })}`
        : translate("feed.status.paused");
    case "connecting":
      return translate("feed.status.connecting");
    case "offline":
      return translate("feed.status.offline");
    default:
      return translate("feed.empty");
  }
}
