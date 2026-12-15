import { orpcClient } from "@/lib/orpc";
import type { DisputeEventItem, DisputeItem } from "./models";

export interface OpenDisputeMutationInput {
  transferId: string;
  amountMinor: number;
  currency: string;
  reasonCode: string;
  details?: string;
  idempotencyKey: string;
}

export function openDispute(input: OpenDisputeMutationInput): Promise<DisputeItem> {
  return orpcClient.payments.disputes.openDispute({
    transferId: input.transferId,
    amountMinor: input.amountMinor,
    currency: input.currency,
    reasonCode: input.reasonCode as
      | "product_not_received"
      | "not_as_described"
      | "fraud"
      | "duplicate"
      | "credit_not_processed"
      | "other",
    ...(input.details ? { details: input.details } : {}),
    idempotencyKey: input.idempotencyKey,
  });
}

export function submitEvidence(input: {
  disputeId: string;
  body: string;
  evidenceUrl?: string;
}): Promise<DisputeEventItem> {
  return orpcClient.payments.disputes.submitEvidence({
    disputeId: input.disputeId,
    body: input.body,
    ...(input.evidenceUrl ? { evidenceUrl: input.evidenceUrl } : {}),
  });
}

export function addDisputeMessage(input: {
  disputeId: string;
  body: string;
}): Promise<DisputeEventItem> {
  return orpcClient.payments.disputes.addDisputeMessage({
    disputeId: input.disputeId,
    body: input.body,
  });
}

export function escalateDispute(input: {
  disputeId: string;
  reason?: string;
}): Promise<DisputeItem> {
  return orpcClient.payments.disputes.escalateDispute({
    disputeId: input.disputeId,
    ...(input.reason ? { reason: input.reason } : {}),
  });
}

export function resolveDispute(input: {
  disputeId: string;
  resolution: "resolved_buyer" | "resolved_seller" | "split";
  resolutionNote?: string;
  amountMinor?: number;
}): Promise<DisputeItem> {
  return orpcClient.payments.disputes.resolveDispute({
    disputeId: input.disputeId,
    resolution: input.resolution,
    ...(input.resolutionNote ? { resolutionNote: input.resolutionNote } : {}),
    ...(input.amountMinor !== undefined ? { amountMinor: input.amountMinor } : {}),
  });
}

/** Redacted audit projection; the API masks party identifiers and audits the read. */
export function exportDisputeAudit(disputeId: string): Promise<Record<string, unknown>> {
  return orpcClient.payments.disputes.exportDisputeAudit({ disputeId });
}
