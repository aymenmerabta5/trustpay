"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useAppForm, useStore } from "@/components/ui/form";
import { useAuthOwnedMutation } from "@/hooks/use-auth-owned-mutation";
import {
  createApiKey,
  createWebhook,
  deleteWebhook,
  revokeApiKey,
  rotateApiKey,
  retryWebhookDelivery,
} from "./mutations";
import { parseEventList } from "./model";
import {
  invalidateDeveloperQueries,
  useDeveloperDeliveriesQuery,
  useDeveloperKeysQuery,
  useDeveloperWebhooksQuery,
} from "./queries";

type DeveloperAction =
  | { kind: "createKey"; name: string; scopes: string[] }
  | { kind: "revokeKey"; keyId: string }
  | { kind: "rotateKey"; keyId: string }
  | { kind: "createWebhook"; url: string; description?: string; events: string[] }
  | { kind: "deleteWebhook"; endpointId: string }
  | { kind: "retryDelivery"; deliveryId: string; endpointId: string };

interface RevealedSecret {
  label: string;
  value: string;
  kind: "apiKey" | "rotation" | "webhookSecret";
}

export function useDeveloperWorkspace() {
  const queryClient = useQueryClient();
  const keysQuery = useDeveloperKeysQuery();
  const webhooksQuery = useDeveloperWebhooksQuery();
  const [selectedEndpointId, setSelectedEndpointId] = useState<string | null>(null);
  const deliveriesQuery = useDeveloperDeliveriesQuery(selectedEndpointId);
  const [revealed, setRevealed] = useState<RevealedSecret | null>(null);

  const keyForm = useAppForm({
    defaultValues: { name: "", scopes: "read" },
    onSubmit: async ({ value }): Promise<void> => {
      await mutation.run({
        kind: "createKey",
        name: value.name,
        scopes: parseEventList(value.scopes),
      });
    },
  });
  const keyName = useStore(keyForm.store, (state) => state.values.name);
  const keyScopes = useStore(keyForm.store, (state) => state.values.scopes);

  const webhookForm = useAppForm({
    defaultValues: { url: "", description: "", events: "payment.completed" },
    onSubmit: async ({ value }): Promise<void> => {
      await mutation.run({
        kind: "createWebhook",
        url: value.url,
        description: value.description || undefined,
        events: parseEventList(value.events),
      });
    },
  });
  const webhookUrl = useStore(webhookForm.store, (state) => state.values.url);
  const webhookDescription = useStore(webhookForm.store, (state) => state.values.description);
  const webhookEvents = useStore(webhookForm.store, (state) => state.values.events);

  const mutation = useAuthOwnedMutation(
    async (action: DeveloperAction, _isCurrent) => {
      switch (action.kind) {
        case "createKey": {
          const created = await createApiKey(action);
          return {
            revealed: {
              kind: "apiKey" as const,
              value: created.secret,
              label: created.apiKey.name,
            },
          };
        }
        case "rotateKey": {
          const rotated = await rotateApiKey(action.keyId);
          return {
            revealed: {
              kind: "rotation" as const,
              value: rotated.secret,
              label: rotated.apiKey.name,
            },
          };
        }
        case "revokeKey":
          await revokeApiKey(action.keyId);
          return { revealed: null };
        case "createWebhook": {
          const created = await createWebhook(action);
          return {
            revealed: {
              kind: "webhookSecret" as const,
              value: created.signingSecret ?? "",
              label: created.url,
            },
          };
        }
        case "deleteWebhook":
          await deleteWebhook(action.endpointId);
          return { revealed: null };
        case "retryDelivery":
          await retryWebhookDelivery(action.deliveryId);
          return { revealed: null };
      }
    },
    {
      onSuccess: async (result, _action, isCurrent) => {
        await invalidateDeveloperQueries(queryClient);
        if (isCurrent() && result.revealed?.value) {
          setRevealed(result.revealed);
        }
      },
    },
  );

  return {
    keys: keysQuery.data?.items ?? [],
    webhooks: webhooksQuery.data?.items ?? [],
    deliveries: deliveriesQuery.data?.items ?? [],
    selectedEndpointId,
    selectEndpoint: setSelectedEndpointId,
    keyName,
    setKeyName: (value: string) => keyForm.setFieldValue("name", value),
    keyScopes,
    setKeyScopes: (value: string) => keyForm.setFieldValue("scopes", value),
    webhookUrl,
    setWebhookUrl: (value: string) => webhookForm.setFieldValue("url", value),
    webhookDescription,
    setWebhookDescription: (value: string) => webhookForm.setFieldValue("description", value),
    webhookEvents,
    setWebhookEvents: (value: string) => webhookForm.setFieldValue("events", value),
    revealed,
    dismissRevealed: () => setRevealed(null),
    pending: mutation.isPending,
    error:
      mutation.error?.message ?? keysQuery.error?.message ?? webhooksQuery.error?.message ?? null,
    submitKey: () => {
      void keyForm.handleSubmit();
    },
    submitWebhook: () => {
      void webhookForm.handleSubmit();
    },
    revokeKey: (keyId: string) => {
      void mutation.run({ kind: "revokeKey", keyId });
    },
    rotateKey: (keyId: string) => {
      void mutation.run({ kind: "rotateKey", keyId });
    },
    removeWebhook: (endpointId: string) => {
      void mutation.run({ kind: "deleteWebhook", endpointId });
    },
    retryDelivery: (deliveryId: string, endpointId: string) => {
      void mutation.run({ kind: "retryDelivery", deliveryId, endpointId });
    },
  };
}
