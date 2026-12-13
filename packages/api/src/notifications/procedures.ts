import { implement } from "@orpc/server";
import { createNotificationActions } from "./actions";
import { notificationsContract } from "./contract";
import type { NotificationsTransportContext } from "./context";

export function createNotificationProcedures<TContext extends NotificationsTransportContext>() {
  const implementer = implement<typeof notificationsContract, TContext>(notificationsContract);
  const actions = createNotificationActions<TContext>();
  return {
    createSelf: implementer.createSelf.handler(actions.createSelf),
    listInbox: implementer.listInbox.handler(actions.listInbox),
    markRead: implementer.markRead.handler(actions.markRead),
    registerDevice: implementer.registerDevice.handler(actions.registerDevice),
  };
}

export type NotificationProcedures<TContext extends NotificationsTransportContext> = ReturnType<
  typeof createNotificationProcedures<TContext>
>;
