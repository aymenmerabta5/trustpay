import type * as React from "react";
import { View } from "react-native";
import { Button } from "@/components/ui/button";
import type { AdminNativeTranslate } from "@/features/admin-users/messages";
import type { AnalystQueueItem } from "../types";

/** Lifecycle buttons for the selected queue item (claim/release/reopen/...). */
export function ReviewActions({
  t,
  selected,
  busy,
  claim,
  release,
  escalate,
  reopen,
  override,
}: {
  t: AdminNativeTranslate;
  selected: AnalystQueueItem;
  busy: boolean;
  claim(): void;
  release(): void;
  escalate(): void;
  reopen(): void;
  override(): void;
}): React.JSX.Element {
  const closed =
    selected.status === "decided" ||
    selected.status === "escalated" ||
    selected.status === "expired";
  return (
    <View className="flex-row flex-wrap gap-2">
      {selected.status === "pending" ? (
        <Button size="sm" disabled={busy} onPress={claim}>
          {t("queue.claim")}
        </Button>
      ) : null}
      {selected.status === "in_review" ? (
        <>
          <Button size="sm" variant="outline" disabled={busy} onPress={release}>
            {t("queue.release")}
          </Button>
          <Button size="sm" variant="outline" disabled={busy} onPress={escalate}>
            {t("queue.escalate")}
          </Button>
        </>
      ) : null}
      {closed ? (
        <>
          <Button size="sm" variant="outline" disabled={busy} onPress={reopen}>
            {t("queue.reopen")}
          </Button>
          <Button size="sm" variant="outline" disabled={busy} onPress={override}>
            {t("queue.override")}
          </Button>
        </>
      ) : null}
    </View>
  );
}
