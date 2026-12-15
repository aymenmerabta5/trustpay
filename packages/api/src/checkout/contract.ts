import { oc } from "@orpc/contract";
import {
  createCheckoutSessionInputSchema,
  createCheckoutSessionOutputSchema,
  getCheckoutSessionInputSchema,
  getCheckoutSessionOutputSchema,
  payCheckoutSessionInputSchema,
  payCheckoutSessionOutputSchema,
  cancelCheckoutSessionInputSchema,
  cancelCheckoutSessionOutputSchema,
  listCheckoutSessionsInputSchema,
  listCheckoutSessionsOutputSchema,
  createPaymentLinkInputSchema,
  createPaymentLinkOutputSchema,
  listPaymentLinksInputSchema,
  listPaymentLinksOutputSchema,
  getPaymentLinkInputSchema,
  getPaymentLinkOutputSchema,
  updatePaymentLinkInputSchema,
  updatePaymentLinkOutputSchema,
  deactivatePaymentLinkInputSchema,
  deactivatePaymentLinkOutputSchema,
  verifyCheckoutQrInputSchema,
  verifyCheckoutQrOutputSchema,
} from "./schemas";

const checkoutContractErrors = {
  UNAUTHORIZED: { message: "Authentication is required" },
  FORBIDDEN: { message: "The operation is not permitted" },
  NOT_FOUND: { message: "The resource was not found" },
  BAD_REQUEST: { message: "The request is invalid" },
  CONFLICT: { message: "The request conflicts with current state" },
  NOT_IMPLEMENTED: { message: "Reserved for Wave 1 implementation" },
  INTERNAL_SERVER_ERROR: { message: "The operation could not be committed" },
} as const;

export const checkoutContract = {
  createCheckoutSession: oc
    .route({ method: "POST", path: "/payments/checkout/sessions" })
    .errors(checkoutContractErrors)
    .input(createCheckoutSessionInputSchema)
    .output(createCheckoutSessionOutputSchema),
  getCheckoutSession: oc
    .route({ method: "GET", path: "/payments/checkout/sessions/{sessionId}" })
    .errors(checkoutContractErrors)
    .input(getCheckoutSessionInputSchema)
    .output(getCheckoutSessionOutputSchema),
  payCheckoutSession: oc
    .route({ method: "POST", path: "/payments/checkout/sessions/{sessionId}/pay" })
    .errors(checkoutContractErrors)
    .input(payCheckoutSessionInputSchema)
    .output(payCheckoutSessionOutputSchema),
  cancelCheckoutSession: oc
    .route({ method: "POST", path: "/payments/checkout/sessions/{sessionId}/cancel" })
    .errors(checkoutContractErrors)
    .input(cancelCheckoutSessionInputSchema)
    .output(cancelCheckoutSessionOutputSchema),
  listCheckoutSessions: oc
    .route({ method: "GET", path: "/payments/checkout/sessions" })
    .errors(checkoutContractErrors)
    .input(listCheckoutSessionsInputSchema)
    .output(listCheckoutSessionsOutputSchema),
  verifyCheckoutQr: oc
    .route({ method: "POST", path: "/payments/checkout/qr/verify" })
    .errors(checkoutContractErrors)
    .input(verifyCheckoutQrInputSchema)
    .output(verifyCheckoutQrOutputSchema),
};

export const linksContract = {
  createPaymentLink: oc
    .route({ method: "POST", path: "/payments/links" })
    .errors(checkoutContractErrors)
    .input(createPaymentLinkInputSchema)
    .output(createPaymentLinkOutputSchema),
  listPaymentLinks: oc
    .route({ method: "GET", path: "/payments/links" })
    .errors(checkoutContractErrors)
    .input(listPaymentLinksInputSchema)
    .output(listPaymentLinksOutputSchema),
  getPaymentLink: oc
    .route({ method: "GET", path: "/payments/links/{linkId}" })
    .errors(checkoutContractErrors)
    .input(getPaymentLinkInputSchema)
    .output(getPaymentLinkOutputSchema),
  updatePaymentLink: oc
    .route({ method: "POST", path: "/payments/links/{linkId}" })
    .errors(checkoutContractErrors)
    .input(updatePaymentLinkInputSchema)
    .output(updatePaymentLinkOutputSchema),
  deactivatePaymentLink: oc
    .route({ method: "POST", path: "/payments/links/{linkId}/deactivate" })
    .errors(checkoutContractErrors)
    .input(deactivatePaymentLinkInputSchema)
    .output(deactivatePaymentLinkOutputSchema),
};
