import type * as React from "react";
import { usePushRegistration } from "./use-push-registration";

/**
 * Feature-root container hosting the additive push registration (A12 Wave 1),
 * mounted by the root providers next to `PushNotificationObserver`. All
 * workflow lives in `use-push-registration.ts`; the existing notifications
 * workspace screen and its manual enable-push action are unchanged.
 */
export function PushTokenRegistrar({ enabled }: { enabled: boolean }): React.JSX.Element | null {
  usePushRegistration(enabled);
  return null;
}
