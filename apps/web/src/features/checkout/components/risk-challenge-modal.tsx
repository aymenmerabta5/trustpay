"use client";

import type * as React from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";

/**
 * Step-up (challenge) modal. The server issues a one-time challenge bound to
 * the checkout session; the payer enters the OTP and the server verifies and
 * consumes it. There is no client-side "completed" flag.
 */
export function RiskChallengeModal({
  open,
  pending,
  challengeId,
  otpCode,
  onOtpChange,
  devOtpCode,
  onSubmit,
  onCancel,
}: {
  open: boolean;
  pending: boolean;
  challengeId: string | null;
  otpCode: string;
  onOtpChange(value: string): void;
  /** Development delivery hint, only present when the server returned it. */
  devOtpCode: string | null;
  onSubmit(): void;
  onCancel(): void;
}): React.JSX.Element {
  const t = useTranslations("checkout");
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
        {challengeId ? (
          <div className="flex flex-col gap-2">
            <label className="text-sm font-medium" htmlFor="checkout-otp">
              {t("challenge.codeLabel")}
            </label>
            <Input
              id="checkout-otp"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={otpCode}
              onChange={(event) => onOtpChange(event.target.value.replace(/\D/g, "").slice(0, 6))}
            />
            {devOtpCode ? (
              <p className="text-xs text-muted-foreground">
                {t("challenge.devCode", { code: devOtpCode })}
              </p>
            ) : null}
          </div>
        ) : null}
        <DialogFooter>
          <Button type="button" variant="outline" disabled={pending} onClick={onCancel}>
            {t("challenge.cancel")}
          </Button>
          <Button
            type="button"
            disabled={pending || !challengeId || otpCode.length !== 6}
            onClick={onSubmit}
          >
            {t("challenge.continue")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
