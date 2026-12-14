"use client";
import { orpcClient } from "@/lib/orpc";

export function createApiKey(input: { name: string; scopes: string[] }) {
  return orpcClient.payments.dev.createApiKey({ name: input.name, scopes: input.scopes });
}

export function revokeApiKey(keyId: string) {
  return orpcClient.payments.dev.revokeApiKey({ keyId });
}

export function rotateApiKey(keyId: string) {
  return orpcClient.payments.dev.rotateApiKey({ keyId });
}

export function createWebhook(input: { url: string; description?: string; events: string[] }) {
  return orpcClient.payments.dev.createWebhook(input);
}

export function deleteWebhook(endpointId: string) {
  return orpcClient.payments.dev.deleteWebhook({ endpointId });
}

export function retryWebhookDelivery(deliveryId: string) {
  return orpcClient.payments.dev.retryWebhookDelivery({ deliveryId });
}

export function exportStatement(input: {
  currency: string;
  from: string;
  to: string;
  format: "csv" | "json";
}) {
  return orpcClient.payments.statements.exportStatement(input);
}
