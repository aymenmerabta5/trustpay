import "server-only";
import { createNotificationService } from "../../notifications/index";
import { fingerprintNotificationDeviceToken } from "./adapters/notifications/token-protection";
import { postgresNotificationAdapter } from "./adapters/notifications/postgres";

export function createNotificationServiceForRequest() {
  return createNotificationService({
    repository: postgresNotificationAdapter,
    deviceTokens: { fingerprint: fingerprintNotificationDeviceToken },
  });
}
