import { implement } from "@orpc/server";
import { createDeveloperActions, createStatementsActions } from "./actions";
import { developerContract, statementsContract } from "./contract";
import type { DeveloperTransportContext } from "./context";

export function createDeveloperProcedures<TContext extends DeveloperTransportContext>() {
  const implementer = implement<typeof developerContract, TContext>(developerContract);
  const actions = createDeveloperActions();
  return {
    listApiKeys: implementer.listApiKeys.handler(actions.listApiKeys),
    createApiKey: implementer.createApiKey.handler(actions.createApiKey),
    revokeApiKey: implementer.revokeApiKey.handler(actions.revokeApiKey),
    rotateApiKey: implementer.rotateApiKey.handler(actions.rotateApiKey),
    listWebhooks: implementer.listWebhooks.handler(actions.listWebhooks),
    createWebhook: implementer.createWebhook.handler(actions.createWebhook),
    updateWebhook: implementer.updateWebhook.handler(actions.updateWebhook),
    deleteWebhook: implementer.deleteWebhook.handler(actions.deleteWebhook),
    listWebhookDeliveries: implementer.listWebhookDeliveries.handler(actions.listWebhookDeliveries),
    retryWebhookDelivery: implementer.retryWebhookDelivery.handler(actions.retryWebhookDelivery),
  };
}

export type DeveloperProcedures<TContext extends DeveloperTransportContext> = ReturnType<
  typeof createDeveloperProcedures<TContext>
>;

export function createStatementsProcedures<TContext extends DeveloperTransportContext>() {
  const implementer = implement<typeof statementsContract, TContext>(statementsContract);
  const actions = createStatementsActions();
  return {
    listStatements: implementer.listStatements.handler(actions.listStatements),
    getStatement: implementer.getStatement.handler(actions.getStatement),
    exportStatement: implementer.exportStatement.handler(actions.exportStatement),
    getReceipt: implementer.getReceipt.handler(actions.getReceipt),
  };
}

export type StatementsProcedures<TContext extends DeveloperTransportContext> = ReturnType<
  typeof createStatementsProcedures<TContext>
>;
