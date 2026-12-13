import "server-only";
export {
  createNotificationService,
  type NotificationService,
  type NotificationServiceDependencies,
} from "./service";
export { NotificationError, NOTIFICATION_ERROR_CODES, isNotificationError } from "./errors";
export { NOTIFICATION_DEVICE_PLATFORMS } from "./contracts";
export {
  defineConvexNotificationAdapter,
  definePostgresNotificationAdapter,
} from "./adapter-contracts";
export type {
  NotificationActor,
  NotificationDevicePlatform,
  NotificationDeviceRegistration,
  NotificationInboxPage,
  NotificationMutationResult,
  NotificationPublishInput,
  NotificationRecord,
} from "./contracts";
export type {
  NotificationDeviceTokenPort,
  NotificationRepositoryPort,
  RegisterNotificationDeviceResult,
} from "./ports";
export type {
  ConvexNotificationAdapter,
  NotificationAdapterParity,
  PostgresNotificationAdapter,
} from "./adapter-contracts";
