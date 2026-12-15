"use client";

import type * as React from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

/**
 * Step-up (risk challenge) sheet shared by send, request and request-token
 * flows. Mirrors the web challenge dialog: the actual OTP screen is owned by
 * the risk slice, this shell resumes the payment with `stepUpCompleted` once
 * verification succeeds.
 */
export function RiskChallengeDialog({
  open,
  pending,
  t,
  onContinue,
  onCancel,
}: {
  open: boolean;
  pending: boolean;
  t: (key: string) => string;
  onContinue(): void;
  onCancel(): void;
}): React.JSX.Element {
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        // Backdrop/back dismiss mirrors the web dialog, but never abandon a
        // step-up resume that is already in flight.
        if (!next && !pending) onCancel();
      }}
    >
      <DialogContent accessibilityLabel={t("challenge.title")} className="gap-4">
        <DialogHeader>
          <DialogTitle>{t("challenge.title")}</DialogTitle>
          <DialogDescription>{t("challenge.description")}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" disabled={pending} onPress={onCancel}>
            {t("challenge.cancel")}
          </Button>
          <Button disabled={pending} isLoading={pending} onPress={onContinue}>
            {t("challenge.continue")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
