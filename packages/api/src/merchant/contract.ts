import { oc } from "@orpc/contract";
import {
  getMyMerchantInputSchema,
  getMyMerchantOutputSchema,
  createMerchantInputSchema,
  createMerchantOutputSchema,
  updateMerchantInputSchema,
  updateMerchantOutputSchema,
  listProductsInputSchema,
  listProductsOutputSchema,
  createProductInputSchema,
  createProductOutputSchema,
  updateProductInputSchema,
  updateProductOutputSchema,
  deactivateProductInputSchema,
  deactivateProductOutputSchema,
  createInvoiceInputSchema,
  createInvoiceOutputSchema,
  listInvoicesInputSchema,
  listInvoicesOutputSchema,
  getInvoiceInputSchema,
  getInvoiceOutputSchema,
  issueInvoiceInputSchema,
  issueInvoiceOutputSchema,
  voidInvoiceInputSchema,
  voidInvoiceOutputSchema,
  payInvoiceInputSchema,
  payInvoiceOutputSchema,
  requestPayoutInputSchema,
  requestPayoutOutputSchema,
  listPayoutsInputSchema,
  listPayoutsOutputSchema,
} from "./schemas";

const merchantContractErrors = {
  UNAUTHORIZED: { message: "Authentication is required" },
  FORBIDDEN: { message: "The operation is not permitted" },
  NOT_FOUND: { message: "The resource was not found" },
  BAD_REQUEST: { message: "The request is invalid" },
  CONFLICT: { message: "The request conflicts with current state" },
  NOT_IMPLEMENTED: { message: "Reserved for Wave 1 implementation" },
  INTERNAL_SERVER_ERROR: { message: "The operation could not be committed" },
} as const;

export const merchantContract = {
  getMyMerchant: oc
    .route({ method: "GET", path: "/payments/merchant/me" })
    .errors(merchantContractErrors)
    .input(getMyMerchantInputSchema)
    .output(getMyMerchantOutputSchema),
  createMerchant: oc
    .route({ method: "POST", path: "/payments/merchant" })
    .errors(merchantContractErrors)
    .input(createMerchantInputSchema)
    .output(createMerchantOutputSchema),
  updateMerchant: oc
    .route({ method: "POST", path: "/payments/merchant/me/update" })
    .errors(merchantContractErrors)
    .input(updateMerchantInputSchema)
    .output(updateMerchantOutputSchema),
  listProducts: oc
    .route({ method: "GET", path: "/payments/merchant/products" })
    .errors(merchantContractErrors)
    .input(listProductsInputSchema)
    .output(listProductsOutputSchema),
  createProduct: oc
    .route({ method: "POST", path: "/payments/merchant/products" })
    .errors(merchantContractErrors)
    .input(createProductInputSchema)
    .output(createProductOutputSchema),
  updateProduct: oc
    .route({ method: "POST", path: "/payments/merchant/products/{productId}" })
    .errors(merchantContractErrors)
    .input(updateProductInputSchema)
    .output(updateProductOutputSchema),
  deactivateProduct: oc
    .route({ method: "POST", path: "/payments/merchant/products/{productId}/deactivate" })
    .errors(merchantContractErrors)
    .input(deactivateProductInputSchema)
    .output(deactivateProductOutputSchema),
  createInvoice: oc
    .route({ method: "POST", path: "/payments/merchant/invoices" })
    .errors(merchantContractErrors)
    .input(createInvoiceInputSchema)
    .output(createInvoiceOutputSchema),
  listInvoices: oc
    .route({ method: "GET", path: "/payments/merchant/invoices" })
    .errors(merchantContractErrors)
    .input(listInvoicesInputSchema)
    .output(listInvoicesOutputSchema),
  getInvoice: oc
    .route({ method: "GET", path: "/payments/merchant/invoices/{invoiceId}" })
    .errors(merchantContractErrors)
    .input(getInvoiceInputSchema)
    .output(getInvoiceOutputSchema),
  issueInvoice: oc
    .route({ method: "POST", path: "/payments/merchant/invoices/{invoiceId}/issue" })
    .errors(merchantContractErrors)
    .input(issueInvoiceInputSchema)
    .output(issueInvoiceOutputSchema),
  voidInvoice: oc
    .route({ method: "POST", path: "/payments/merchant/invoices/{invoiceId}/void" })
    .errors(merchantContractErrors)
    .input(voidInvoiceInputSchema)
    .output(voidInvoiceOutputSchema),
  payInvoice: oc
    .route({ method: "POST", path: "/payments/merchant/invoices/{invoiceId}/pay" })
    .errors(merchantContractErrors)
    .input(payInvoiceInputSchema)
    .output(payInvoiceOutputSchema),
  requestPayout: oc
    .route({ method: "POST", path: "/payments/merchant/payouts" })
    .errors(merchantContractErrors)
    .input(requestPayoutInputSchema)
    .output(requestPayoutOutputSchema),
  listPayouts: oc
    .route({ method: "GET", path: "/payments/merchant/payouts" })
    .errors(merchantContractErrors)
    .input(listPayoutsInputSchema)
    .output(listPayoutsOutputSchema),
};
