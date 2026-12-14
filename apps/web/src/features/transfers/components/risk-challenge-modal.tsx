"use client";

import type * as React from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";

/**
 * Modal shell for the risk step-up (challenge) intent. The actual OTP
 * verification screen is owned by the risk slice (A08); this shell calls
 * `onRequestStepUp` so the owning hook can resume the payment with
 * `stepUpCompleted` once A08's screen reports completion.
 */
export function RiskChallengeModal({
  open,
  pending,
  onRequestStepUp,
  onCancel,
}: {
  open: boolean;
  pending: boolean;
  onRequestStepUp(): void;
  onCancel(): void;
}): React.JSX.Element {
  const t = useTranslations("transfers");
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onCancel();
      }}
    >
      <DialogContent showCloseButton={false}>
        <DialogTitle>{t("challenge.title")}</DialogTitle>
        <DialogDescription>{t("challenge.description")}</DialogDescription>
        <DialogFooter>
          <Button type="button" variant="outline" disabled={pending} onClick={onCancel}>
            {t("challenge.cancel")}
          </Button>
          <Button type="button" disabled={pending} onClick={onRequestStepUp}>
            {t("challenge.continue")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
