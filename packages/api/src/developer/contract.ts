import { oc } from "@orpc/contract";
import {
  listApiKeysInputSchema,
  listApiKeysOutputSchema,
  createApiKeyInputSchema,
  createApiKeyOutputSchema,
  revokeApiKeyInputSchema,
  revokeApiKeyOutputSchema,
  rotateApiKeyInputSchema,
  rotateApiKeyOutputSchema,
  listWebhooksInputSchema,
  listWebhooksOutputSchema,
  createWebhookInputSchema,
  createWebhookOutputSchema,
  updateWebhookInputSchema,
  updateWebhookOutputSchema,
  deleteWebhookInputSchema,
  deleteWebhookOutputSchema,
  listWebhookDeliveriesInputSchema,
  listWebhookDeliveriesOutputSchema,
  retryWebhookDeliveryInputSchema,
  retryWebhookDeliveryOutputSchema,
  listStatementsInputSchema,
  listStatementsOutputSchema,
  getStatementInputSchema,
  getStatementOutputSchema,
  exportStatementInputSchema,
  exportStatementOutputSchema,
  getReceiptInputSchema,
  getReceiptOutputSchema,
} from "./schemas";

const developerContractErrors = {
  UNAUTHORIZED: { message: "Authentication is required" },
  FORBIDDEN: { message: "The operation is not permitted" },
  NOT_FOUND: { message: "The resource was not found" },
  BAD_REQUEST: { message: "The request is invalid" },
  CONFLICT: { message: "The request conflicts with current state" },
  NOT_IMPLEMENTED: { message: "Reserved for Wave 1 implementation" },
  INTERNAL_SERVER_ERROR: { message: "The operation could not be committed" },
} as const;

export const developerContract = {
  listApiKeys: oc
    .route({ method: "GET", path: "/payments/dev/api-keys" })
    .errors(developerContractErrors)
    .input(listApiKeysInputSchema)
    .output(listApiKeysOutputSchema),
  createApiKey: oc
    .route({ method: "POST", path: "/payments/dev/api-keys" })
    .errors(developerContractErrors)
    .input(createApiKeyInputSchema)
    .output(createApiKeyOutputSchema),
  revokeApiKey: oc
    .route({ method: "POST", path: "/payments/dev/api-keys/{keyId}/revoke" })
    .errors(developerContractErrors)
    .input(revokeApiKeyInputSchema)
    .output(revokeApiKeyOutputSchema),
  rotateApiKey: oc
    .route({ method: "POST", path: "/payments/dev/api-keys/{keyId}/rotate" })
    .errors(developerContractErrors)
    .input(rotateApiKeyInputSchema)
    .output(rotateApiKeyOutputSchema),
  listWebhooks: oc
    .route({ method: "GET", path: "/payments/dev/webhooks" })
    .errors(developerContractErrors)
    .input(listWebhooksInputSchema)
    .output(listWebhooksOutputSchema),
  createWebhook: oc
    .route({ method: "POST", path: "/payments/dev/webhooks" })
    .errors(developerContractErrors)
    .input(createWebhookInputSchema)
    .output(createWebhookOutputSchema),
  updateWebhook: oc
    .route({ method: "POST", path: "/payments/dev/webhooks/{endpointId}" })
    .errors(developerContractErrors)
    .input(updateWebhookInputSchema)
    .output(updateWebhookOutputSchema),
  deleteWebhook: oc
    .route({ method: "POST", path: "/payments/dev/webhooks/{endpointId}/delete" })
    .errors(developerContractErrors)
    .input(deleteWebhookInputSchema)
    .output(deleteWebhookOutputSchema),
  listWebhookDeliveries: oc
    .route({ method: "GET", path: "/payments/dev/webhooks/{endpointId}/deliveries" })
    .errors(developerContractErrors)
    .input(listWebhookDeliveriesInputSchema)
    .output(listWebhookDeliveriesOutputSchema),
  retryWebhookDelivery: oc
    .route({ method: "POST", path: "/payments/dev/deliveries/{deliveryId}/retry" })
    .errors(developerContractErrors)
    .input(retryWebhookDeliveryInputSchema)
    .output(retryWebhookDeliveryOutputSchema),
};

export const statementsContract = {
  listStatements: oc
    .route({ method: "GET", path: "/payments/statements" })
    .errors(developerContractErrors)
    .input(listStatementsInputSchema)
    .output(listStatementsOutputSchema),
  getStatement: oc
    .route({ method: "GET", path: "/payments/statements/{statementId}" })
    .errors(developerContractErrors)
    .input(getStatementInputSchema)
    .output(getStatementOutputSchema),
  exportStatement: oc
    .route({ method: "POST", path: "/payments/statements/export" })
    .errors(developerContractErrors)
    .input(exportStatementInputSchema)
    .output(exportStatementOutputSchema),
  // Additive (A11): receipt data by payment (ledger transaction) id.
  getReceipt: oc
    .route({ method: "GET", path: "/payments/statements/receipts/{paymentId}" })
    .errors(developerContractErrors)
    .input(getReceiptInputSchema)
    .output(getReceiptOutputSchema),
};
