import "server-only";

import { inArray } from "drizzle-orm";
import { db as defaultDb, users } from "@repo/database";
import type { DriftAlertNotifier } from "./drift-service";

type Database = typeof defaultDb;

/** The subset of the notification service the monitoring dispatch needs. */
export interface MonitoringNotificationPublisher {
  publish(
    actor: { userId: string },
    input: {
      kind: string;
      title: string;
      body: string;
      href?: string;
      data?: Readonly<Record<string, string | number | boolean | null>>;
    },
  ): Promise<unknown>;
}

export interface MonitoringNotificationResult {
  delivered: number;
  failed: number;
  errors: string[];
}

const MAX_REPORTED_ERRORS = 10;
const MAX_BODY = 2_000;

/**
 * Fan one operational message out to every administrator's real inbox. Uses
 * the application notification port, so an alert is not only a database row.
 */
export async function notifyAdministrators(
  deps: { notifications: MonitoringNotificationPublisher; database?: Database },
  input: {
    kind: string;
    title: string;
    body: string;
    href?: string;
    data?: Readonly<Record<string, string | number | boolean | null>>;
  },
): Promise<MonitoringNotificationResult> {
  const database = deps.database ?? defaultDb;
  const admins = await database
    .select({ id: users.id })
    .from(users)
    .where(inArray(users.role, ["admin", "superAdmin"]));
  const errors: string[] = [];
  let delivered = 0;
  for (const admin of admins) {
    try {
      await deps.notifications.publish({ userId: admin.id }, input);
      delivered += 1;
    } catch (error) {
      if (errors.length < MAX_REPORTED_ERRORS) {
        errors.push(error instanceof Error ? error.message : "notification failed");
      }
    }
  }
  return { delivered, failed: admins.length - delivered, errors };
}

/** Drift-specific adapter over `notifyAdministrators`. */
export function createAdminDriftNotifier(deps: {
  notifications: MonitoringNotificationPublisher;
  database?: Database;
}): DriftAlertNotifier {
  return {
    async notify({ snapshot, alerts }) {
      const level = alerts.some((alert) => alert.level === "alert") ? "alert" : "watch";
      const body = alerts
        .slice(0, 5)
        .map((alert) => alert.message)
        .join("; ")
        .slice(0, MAX_BODY);
      return await notifyAdministrators(deps, {
        kind: "risk.drift.alert",
        title: `Fraud drift ${level}: ${alerts.length} signal(s)`,
        body: body || "Drift thresholds crossed on the latest snapshot.",
        href: "/admin/risk",
        data: { snapshotId: snapshot.id, alerts: alerts.length, level },
      });
    },
  };
}
