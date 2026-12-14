"use client";

import { useState } from "react";
import { Linking } from "react-native";
import { useForm, useStore } from "@tanstack/react-form";
import { useRouter } from "expo-router";
import { useAuthOwnedMutation } from "@/hooks/use-auth-owned-mutation";
import { addDisputeMessage, escalateDispute, submitEvidence } from "./mutations";
import { isDisputeOpen, isSafeExternalUrl, machineErrorCode } from "./models";
import { useDispute, useDisputeEvents, useInvalidateDisputes } from "./queries";
import { useDisputesT } from "./use-disputes-translations";

const ERROR_KEYS: Record<string, string> = {
  DISPUTE_FORBIDDEN: "forbidden",
  DISPUTE_INVALID_TRANSITION: "closed",
  DISPUTE_INVALID_INPUT: "invalidInput",
  DISPUTE_NOT_FOUND: "notFound",
};

type DetailAction =
  | { kind: "evidence"; body: string; evidenceUrl?: string }
  | { kind: "message"; body: string }
  | { kind: "escalate" };

export function useDisputeDetail(disputeId: string) {
  const t = useDisputesT();
  const router = useRouter();
  const invalidateDisputes = useInvalidateDisputes(disputeId);
  const dispute = useDispute(disputeId);
  const events = useDisputeEvents(disputeId);
  const [noticeKey, setNoticeKey] = useState<string | null>(null);

  const evidenceForm = useForm({
    defaultValues: { body: "", evidenceUrl: "" },
    onSubmit: async () => undefined,
  });
  const evidenceValues = useStore(evidenceForm.store, (state) => state.values);

  const messageForm = useForm({
    defaultValues: { body: "" },
    onSubmit: async () => undefined,
  });
  const messageValues = useStore(messageForm.store, (state) => state.values);

  const mutation = useAuthOwnedMutation(
    async (action: DetailAction) => {
      if (action.kind === "evidence") {
        const event = await submitEvidence({
          disputeId,
          body: action.body,
          ...(action.evidenceUrl ? { evidenceUrl: action.evidenceUrl } : {}),
        });
        return { kind: "evidence" as const, event };
      }
      if (action.kind === "message") {
        const event = await addDisputeMessage({ disputeId, body: action.body });
        return { kind: "message" as const, event };
      }
      const updated = await escalateDispute({ disputeId });
      return { kind: "escalated" as const, dispute: updated };
    },
    {
      onSuccess: async (outcome, action, isCurrent) => {
        if (!isCurrent()) return;
        if (action.kind === "evidence") {
          evidenceForm.setFieldValue("body", "");
          evidenceForm.setFieldValue("evidenceUrl", "");
          setNoticeKey("detail.evidenceSent");
        } else if (action.kind === "message") {
          messageForm.setFieldValue("body", "");
          setNoticeKey("detail.messageSent");
        } else {
          setNoticeKey("detail.escalatedNotice");
        }
        await invalidateDisputes();
      },
    },
  );

  const errorCode = mutation.error ? machineErrorCode(mutation.error) : null;
  const errorKey = errorCode ? ERROR_KEYS[errorCode] : undefined;
  const displayedError = errorKey
    ? t(`errors.${errorKey}`)
    : mutation.error
      ? t("errors.generic")
      : null;

  const status = dispute.data?.status ?? null;
  const canContribute = status !== null && isDisputeOpen(status) && status === "open";

  return {
    dispute: {
      item: dispute.data ?? null,
      loading: dispute.isPending,
      refreshing: dispute.isRefetching,
      error: dispute.error ? t("detail.unavailable") : null,
      retry: () => {
        void dispute.refetch();
      },
    },
    timeline: {
      items: events.data ?? [],
      loading: events.isPending,
      refreshing: events.isRefetching,
      error: events.error ? t("detail.timelineUnavailable") : null,
      retry: () => {
        void events.refetch();
      },
      openEvidence: (url: string) => {
        if (!isSafeExternalUrl(url)) return;
        void Linking.openURL(url).catch(() => undefined);
      },
    },
    evidenceForm: {
      body: evidenceValues.body,
      setBody: (value: string) => evidenceForm.setFieldValue("body", value),
      evidenceUrl: evidenceValues.evidenceUrl,
      setEvidenceUrl: (value: string) => evidenceForm.setFieldValue("evidenceUrl", value),
    },
    messageForm: {
      body: messageValues.body,
      setBody: (value: string) => messageForm.setFieldValue("body", value),
    },
    flow: {
      pending: mutation.isPending,
      displayedError,
      notice: noticeKey ? t(noticeKey) : null,
      canContribute,
      canEscalate: status === "open",
      submitEvidence: () => {
        const body = evidenceValues.body.trim();
        if (!body) return;
        void mutation.run({
          kind: "evidence",
          body,
          ...(evidenceValues.evidenceUrl.trim()
            ? { evidenceUrl: evidenceValues.evidenceUrl.trim() }
            : {}),
        });
      },
      submitMessage: () => {
        const body = messageValues.body.trim();
        if (!body) return;
        void mutation.run({ kind: "message", body });
      },
      escalate: () => {
        void mutation.run({ kind: "escalate" });
      },
    },
    refresh: () => {
      void dispute.refetch();
      void events.refetch();
    },
    goBack: () => {
      if (router.canGoBack()) router.back();
      else router.push("/disputes");
    },
    t,
  };
}

export type DisputeDetailWorkspace = ReturnType<typeof useDisputeDetail>;
