"use client";
import { useState } from "react";
import { useForm, useStore } from "@tanstack/react-form";
import { useAuthOwnedMutation } from "@/hooks/use-auth-owned-mutation";
import { parseEventList } from "./model";
import {
  createApiKey,
  createWebhook,
  deleteWebhook,
  retryWebhookDelivery,
  revokeApiKey,
  rotateApiKey,
} from "./mutations";
import {
  useDeveloperDeliveriesQuery,
  useDeveloperKeysQuery,
  useDeveloperSession,
  useDeveloperWebhooksQuery,
  useRefreshDeveloperQueries,
} from "./queries";
import { useDeveloperT } from "./use-developer-translations";

type DeveloperAction =
  | { kind: "createKey"; name: string; scopes: string[] }
  | { kind: "revokeKey"; keyId: string }
  | { kind: "rotateKey"; keyId: string }
  | { kind: "createWebhook"; url: string; description?: string; events: string[] }
  | { kind: "deleteWebhook"; endpointId: string }
  | { kind: "retryDelivery"; deliveryId: string };

export interface RevealedSecret {
  label: string;
  value: string;
}

export function useDeveloperWorkspace() {
  const t = useDeveloperT();
  const session = useDeveloperSession();
  const refresh = useRefreshDeveloperQueries();
  const keysQuery = useDeveloperKeysQuery();
  const webhooksQuery = useDeveloperWebhooksQuery();
  const [selectedEndpointId, setSelectedEndpointId] = useState<string | null>(null);
  const deliveriesQuery = useDeveloperDeliveriesQuery(selectedEndpointId);
  const [revealed, setRevealed] = useState<RevealedSecret | null>(null);

  const mutation = useAuthOwnedMutation(
    async (action: DeveloperAction) => {
      switch (action.kind) {
        case "createKey": {
          const created = await createApiKey(action);
          return { revealed: { label: created.apiKey.name, value: created.secret } };
        }
        case "rotateKey": {
          const rotated = await rotateApiKey(action.keyId);
          return { revealed: { label: rotated.apiKey.name, value: rotated.secret } };
        }
        case "revokeKey":
          await revokeApiKey(action.keyId);
          return { revealed: null };
        case "createWebhook": {
          const created = await createWebhook(action);
          return {
            revealed: created.signingSecret
              ? { label: created.url, value: created.signingSecret }
              : null,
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
      onSuccess: async (result, action, isCurrent) => {
        await refresh.refresh();
        if (!isCurrent()) return;
        if (action.kind === "deleteWebhook" && selectedEndpointId === action.endpointId) {
          setSelectedEndpointId(null);
        }
        if (result.revealed?.value) setRevealed(result.revealed);
      },
    },
  );

  const keyForm = useForm({
    defaultValues: { name: "", scopes: "read" },
    onSubmit: async ({ value }) => {
      if (!value.name.trim()) return;
      const outcome = await mutation.run({
        kind: "createKey",
        name: value.name.trim(),
        scopes: parseEventList(value.scopes),
      });
      if (outcome.status === "success") keyForm.reset();
    },
  });
  const { name: keyName, scopes: keyScopes } = useStore(keyForm.store, (state) => state.values);

  const webhookForm = useForm({
    defaultValues: { url: "", events: "payment.completed", description: "" },
    onSubmit: async ({ value }) => {
      if (!value.url.trim()) return;
      const outcome = await mutation.run({
        kind: "createWebhook",
        url: value.url.trim(),
        events: parseEventList(value.events),
        description: value.description.trim() || undefined,
      });
      if (outcome.status === "success") webhookForm.reset();
    },
  });
  const {
    url: webhookUrl,
    events: webhookEvents,
    description: webhookDescription,
  } = useStore(webhookForm.store, (state) => state.values);

  const error = mutation.error
    ? t("genericError")
    : keysQuery.error
      ? t("genericError")
      : webhooksQuery.error
        ? t("genericError")
        : deliveriesQuery.error
          ? t("genericError")
          : null;

  return {
    t,
    signedIn: Boolean(session.data?.user),
    sessionPending: session.isPending,
    apiKeys: {
      items: keysQuery.data?.items ?? [],
      loading: keysQuery.isPending,
      error: keysQuery.error ? t("genericError") : null,
      name: keyName,
      setName: (value: string) => keyForm.setFieldValue("name", value),
      scopes: keyScopes,
      setScopes: (value: string) => keyForm.setFieldValue("scopes", value),
      submit: () => void keyForm.handleSubmit(),
      rotate: (keyId: string) => void mutation.run({ kind: "rotateKey", keyId }),
      revoke: (keyId: string) => void mutation.run({ kind: "revokeKey", keyId }),
      retry: () => void keysQuery.refetch(),
    },
    webhooks: {
      items: webhooksQuery.data?.items ?? [],
      loading: webhooksQuery.isPending,
      error: webhooksQuery.error ? t("genericError") : null,
      deliveries: deliveriesQuery.data?.items ?? [],
      deliveriesLoading: deliveriesQuery.isPending,
      deliveriesError: deliveriesQuery.error ? t("genericError") : null,
      retryDeliveries: () => void deliveriesQuery.refetch(),
      selectedEndpointId,
      selectEndpoint: (endpointId: string) =>
        setSelectedEndpointId((current) => (current === endpointId ? null : endpointId)),
      url: webhookUrl,
      setUrl: (value: string) => webhookForm.setFieldValue("url", value),
      events: webhookEvents,
      setEvents: (value: string) => webhookForm.setFieldValue("events", value),
      description: webhookDescription,
      setDescription: (value: string) => webhookForm.setFieldValue("description", value),
      submit: () => void webhookForm.handleSubmit(),
      remove: (endpointId: string) => void mutation.run({ kind: "deleteWebhook", endpointId }),
      retryDelivery: (deliveryId: string) =>
        void mutation.run({ kind: "retryDelivery", deliveryId }),
      retry: () => void webhooksQuery.refetch(),
    },
    revealed,
    dismissRevealed: () => setRevealed(null),
    pending: mutation.isPending,
    error,
    refreshing: refresh.refreshing,
    refresh: refresh.refresh,
  };
}

export type DeveloperWorkspaceModel = ReturnType<typeof useDeveloperWorkspace>;
