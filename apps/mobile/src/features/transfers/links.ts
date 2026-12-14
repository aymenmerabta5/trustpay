import * as Linking from "expo-linking";
import type { PaymentRequestItem } from "./models";

/** In-app path for a money request, matching the web `/request/<token>` route. */
export function requestSharePath(request: Pick<PaymentRequestItem, "id" | "token">): string {
  return `/request/${request.token ?? request.id}`;
}

/**
 * Absolute, shareable link for a money request. `Linking.createURL` resolves
 * the current app origin (custom scheme in a build, Expo origin in dev, https
 * on web) so copied/shared links can be opened again.
 */
export function requestShareUrl(request: Pick<PaymentRequestItem, "id" | "token">): string {
  return Linking.createURL(requestSharePath(request));
}
