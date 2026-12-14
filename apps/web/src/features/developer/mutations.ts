"use client";

import { orpcClient } from "@/lib/orpc";

export async function createApiKey(input: { name: string; scopes: string[] }) {
  return await orpcClient.payments.dev.createApiKey({
    name: input.name,
    scopes: input.scopes,
  });
}

export async function revokeApiKey(keyId: string) {
  return await orpcClient.payments.dev.revokeApiKey({ keyId });
}

export async function rotateApiKey(keyId: string) {
  return await orpcClient.payments.dev.rotateApiKey({ keyId });
}

export async function createWebhook(input: {
  url: string;
  description?: string;
  events: string[];
}) {
  return await orpcClient.payments.dev.createWebhook(input);
}

export async function deleteWebhook(endpointId: string) {
  return await orpcClient.payments.dev.deleteWebhook({ endpointId });
}

export async function retryWebhookDelivery(deliveryId: string) {
  return await orpcClient.payments.dev.retryWebhookDelivery({ deliveryId });
}

export async function exportStatement(input: {
  currency: string;
  from: string;
  to: string;
  format: "csv" | "json";
}) {
  return await orpcClient.payments.statements.exportStatement(input);
}

export async function getStatementDetail(statementId: string) {
  return await orpcClient.payments.statements.getStatement({ statementId });
}
