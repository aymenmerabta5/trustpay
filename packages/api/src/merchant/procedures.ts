import { implement } from "@orpc/server";
import { createMerchantActions } from "./actions";
import { merchantContract } from "./contract";
import type { MerchantTransportContext } from "./context";

export function createMerchantProcedures<TContext extends MerchantTransportContext>() {
  const implementer = implement<typeof merchantContract, TContext>(merchantContract);
  const actions = createMerchantActions();
  return {
    getMyMerchant: implementer.getMyMerchant.handler(actions.getMyMerchant),
    createMerchant: implementer.createMerchant.handler(actions.createMerchant),
    updateMerchant: implementer.updateMerchant.handler(actions.updateMerchant),
    listProducts: implementer.listProducts.handler(actions.listProducts),
    createProduct: implementer.createProduct.handler(actions.createProduct),
    updateProduct: implementer.updateProduct.handler(actions.updateProduct),
    deactivateProduct: implementer.deactivateProduct.handler(actions.deactivateProduct),
    createInvoice: implementer.createInvoice.handler(actions.createInvoice),
    listInvoices: implementer.listInvoices.handler(actions.listInvoices),
    getInvoice: implementer.getInvoice.handler(actions.getInvoice),
    issueInvoice: implementer.issueInvoice.handler(actions.issueInvoice),
    voidInvoice: implementer.voidInvoice.handler(actions.voidInvoice),
    payInvoice: implementer.payInvoice.handler(actions.payInvoice),
    requestPayout: implementer.requestPayout.handler(actions.requestPayout),
    listPayouts: implementer.listPayouts.handler(actions.listPayouts),
  };
}

export type MerchantProcedures<TContext extends MerchantTransportContext> = ReturnType<
  typeof createMerchantProcedures<TContext>
>;
