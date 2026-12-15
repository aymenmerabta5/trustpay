"use client";

import { useState } from "react";
import { useAuthOwnedMutation } from "@/hooks/use-auth-owned-mutation";
import { usePlatformI18n } from "@/lib/i18n";
import { reasonCodeToSafetyMessage, type SafetyLocale } from "@repo/services/risk-safety";
import { verifyCheckoutQr } from "./mutations";
import {
  CHECKOUT_ERROR_KEYS,
  machineErrorCode,
  parseAmountToMinor,
  type VerifyCheckoutQrItem,
} from "./models";

type QrSource = "camera" | "gallery" | "url";

/**
 * QR entry + read-only verification workflow for the pay screen. It owns the
 * payload/confirmation state and returns the view model plus the QR fields the
 * payment mutation attaches to its requests.
 */
export function usePayQr(input: {
  token: string;
  amountValue: string;
  link: { amountMinor: number | null; currency: string } | null;
}) {
  const { locale } = usePlatformI18n();
  const [payload, setPayload] = useState("");
  const [source, setSource] = useState<QrSource>("camera");
  const [verification, setVerification] = useState<VerifyCheckoutQrItem | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [merchantNameConfirmed, setMerchantNameConfirmed] = useState(false);

  const verifyMutation = useAuthOwnedMutation(
    async (action: { merchantNameConfirmed: boolean }) => {
      const link = input.link;
      if (!link) throw new Error("CHECKOUT_LINK_NOT_FOUND");
      const amountMinor =
        link.amountMinor ?? parseAmountToMinor(input.amountValue, link.currency) ?? undefined;
      return await verifyCheckoutQr({
        paymentLinkId: input.token,
        ...(amountMinor !== undefined ? { amountMinor } : {}),
        qrPayload: payload.trim(),
        qrSource: source,
        ...(action.merchantNameConfirmed ? { merchantNameConfirmed: true } : {}),
      });
    },
    {
      onSuccess: (result, _action, isCurrent) => {
        if (!isCurrent()) return;
        setVerification(result);
        setErrorCode(null);
      },
      onError: (error, _action, isCurrent) => {
        if (!isCurrent()) return;
        setVerification(null);
        setErrorCode(machineErrorCode(error));
      },
    },
  );

  /** QR fields for create/pay requests; empty when no payload was entered. */
  function fields(): {
    qrPayload?: string;
    qrSource?: QrSource;
    merchantNameConfirmed?: boolean;
  } {
    const trimmed = payload.trim();
    if (!trimmed) return {};
    return {
      qrPayload: trimmed,
      qrSource: source,
      ...(merchantNameConfirmed ? { merchantNameConfirmed: true } : {}),
    };
  }

  const safetyLocale: SafetyLocale = locale === "fr" || locale === "ar" ? locale : "en";

  return {
    fields,
    view: {
      payload,
      setPayload: (value: string) => {
        setPayload(value);
        setVerification(null);
        setErrorCode(null);
        setMerchantNameConfirmed(false);
      },
      source,
      setSource: (value: QrSource) => {
        setSource(value);
        setVerification(null);
        setErrorCode(null);
      },
      verification,
      safetyWarnings: (verification?.reasonCodes ?? []).map((code) =>
        reasonCodeToSafetyMessage(code, safetyLocale),
      ),
      errorCode,
      errorKey: errorCode ? (CHECKOUT_ERROR_KEYS[errorCode] ?? "generic") : null,
      verifying: verifyMutation.isPending,
      verify: () => {
        if (payload.trim()) void verifyMutation.run({ merchantNameConfirmed });
      },
      merchantNameConfirmed,
      confirmMerchantName: () => {
        setMerchantNameConfirmed(true);
        void verifyMutation.run({ merchantNameConfirmed: true });
      },
    },
  };
}
