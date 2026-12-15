import { implement } from "@orpc/server";
import { createCheckoutActions, createLinksActions } from "./actions";
import { checkoutContract, linksContract } from "./contract";
import type { CheckoutTransportContext } from "./context";

export function createCheckoutProcedures<TContext extends CheckoutTransportContext>() {
  const implementer = implement<typeof checkoutContract, TContext>(checkoutContract);
  const actions = createCheckoutActions();
  return {
    createCheckoutSession: implementer.createCheckoutSession.handler(actions.createCheckoutSession),
    getCheckoutSession: implementer.getCheckoutSession.handler(actions.getCheckoutSession),
    payCheckoutSession: implementer.payCheckoutSession.handler(actions.payCheckoutSession),
    cancelCheckoutSession: implementer.cancelCheckoutSession.handler(actions.cancelCheckoutSession),
    listCheckoutSessions: implementer.listCheckoutSessions.handler(actions.listCheckoutSessions),
    verifyCheckoutQr: implementer.verifyCheckoutQr.handler(actions.verifyCheckoutQr),
  };
}

export type CheckoutProcedures<TContext extends CheckoutTransportContext> = ReturnType<
  typeof createCheckoutProcedures<TContext>
>;

export function createLinksProcedures<TContext extends CheckoutTransportContext>() {
  const implementer = implement<typeof linksContract, TContext>(linksContract);
  const actions = createLinksActions();
  return {
    createPaymentLink: implementer.createPaymentLink.handler(actions.createPaymentLink),
    listPaymentLinks: implementer.listPaymentLinks.handler(actions.listPaymentLinks),
    getPaymentLink: implementer.getPaymentLink.handler(actions.getPaymentLink),
    updatePaymentLink: implementer.updatePaymentLink.handler(actions.updatePaymentLink),
    deactivatePaymentLink: implementer.deactivatePaymentLink.handler(actions.deactivatePaymentLink),
  };
}

export type LinksProcedures<TContext extends CheckoutTransportContext> = ReturnType<
  typeof createLinksProcedures<TContext>
>;
