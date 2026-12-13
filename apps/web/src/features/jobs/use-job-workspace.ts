"use client";
import { useState } from "react";
import { useAppForm, useStore } from "@/components/ui/form";
import { useAuthOwnedMutation } from "@/hooks/use-auth-owned-mutation";
import { useOwnedJobRun } from "./queries";
import { cancelOwnedJob, enqueueOwnedJob } from "./mutations";
import { useSurfaceTranslations } from "@/lib/translations";

type JobAction =
  | { kind: "enqueue"; message: string }
  | { kind: "cancel" | "lookup"; runId: string };
export function useJobWorkspace() {
  const t = useSurfaceTranslations("jobs");
  const messageForm = useAppForm({
    defaultValues: { message: t("defaultMessage") },
    onSubmit: async ({ value }): Promise<void> => {
      await mutation.run({ kind: "enqueue", message: value.message });
    },
  });
  const lookupForm = useAppForm({
    defaultValues: { runId: "" },
    onSubmit: async ({ value }): Promise<void> => {
      await mutation.run({ kind: "lookup", runId: value.runId });
    },
  });
  const message = useStore(messageForm.store, (state) => state.values.message);
  const runId = useStore(lookupForm.store, (state) => state.values.runId);
  const setMessage = (value: string): void => {
    messageForm.setFieldValue("message", value);
  };
  const setRunId = (value: string): void => {
    lookupForm.setFieldValue("runId", value);
  };
  const [selectedRunId, selectRunId] = useState("");
  const runQuery = useOwnedJobRun(selectedRunId);
  const mutation = useAuthOwnedMutation(
    async (action: JobAction) => {
      if (action.kind === "lookup") {
        selectRunId(action.runId);
        try {
          await runQuery.read(action.runId);
        } catch {
          /* The query owns lookup errors and its selected result. */
        }
        return null;
      }
      return action.kind === "enqueue"
        ? enqueueOwnedJob(action.message)
        : cancelOwnedJob(action.runId);
    },
    {
      onSuccess: (value) => {
        if (value === null) return;
        runQuery.accept(value.run);
        setRunId(value.run.id);
        selectRunId(value.run.id);
      },
    },
  );
  const error = mutation.error
    ? mutation.variables?.kind === "enqueue"
      ? t("enqueueError")
      : mutation.variables?.kind === "cancel"
        ? t("cancelError")
        : t("lookupError")
    : runQuery.error
      ? t("lookupError")
      : null;
  return {
    message,
    setMessage,
    runId,
    setRunId,
    result: runQuery.data ?? null,
    error,
    isPending: mutation.isPending || runQuery.isFetching,
    enqueue: () => {
      void messageForm.handleSubmit();
    },
    cancel: () => {
      void mutation.run({ kind: "cancel", runId: lookupForm.state.values.runId });
    },
    refresh: () => {
      void lookupForm.handleSubmit();
    },
  };
}
