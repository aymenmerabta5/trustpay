"use client";
import * as React from "react";
import { useForm } from "@tanstack/react-form";
import { useAuthOwnedMutation } from "@/hooks/use-auth-owned-mutation";
import { createMerchant, updateMerchant } from "./mutations";
import { merchantErrorKey } from "./model";
import { merchantErrorCode, useInvalidateMerchantQueries, type Merchant } from "./queries";
import { useMerchantT } from "./use-merchant-translations";

type OnboardingValues = { businessName: string; slug: string; email: string; currency: string };
type ProfileValues = { businessName: string; email: string; feeBps: string; feeFixedMinor: string };

type ProfileAction =
  | { kind: "onboard"; values: OnboardingValues }
  | { kind: "updateProfile"; values: ProfileValues };

/** Onboarding + profile/fee-schedule editing workflow. */
export function useMerchantProfile() {
  const t = useMerchantT();
  const invalidate = useInvalidateMerchantQueries();
  const [profileOpen, setProfileOpen] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);

  const onboardingForm = useForm({
    defaultValues: {
      businessName: "",
      slug: "",
      email: "",
      currency: "USD",
    } satisfies OnboardingValues,
    onSubmit: async ({ value }) => {
      setFormError(null);
      void mutation.run({ kind: "onboard", values: value });
    },
  });
  const profileForm = useForm({
    defaultValues: {
      businessName: "",
      email: "",
      feeBps: "290",
      feeFixedMinor: "30",
    } satisfies ProfileValues,
    onSubmit: async ({ value }) => {
      setFormError(null);
      void mutation.run({ kind: "updateProfile", values: value });
    },
  });

  const mutation = useAuthOwnedMutation(
    async (action: ProfileAction) => {
      if (action.kind === "onboard") {
        return await createMerchant({
          businessName: action.values.businessName.trim(),
          slug: action.values.slug.trim(),
          email: action.values.email.trim(),
          currency: action.values.currency,
        });
      }
      const feeBps = Number.parseInt(action.values.feeBps, 10);
      const feeFixedMinor = Number.parseInt(action.values.feeFixedMinor, 10);
      if (!Number.isInteger(feeBps) || !Number.isInteger(feeFixedMinor)) {
        throw new Error("invalid-fee-schedule");
      }
      return await updateMerchant({
        businessName: action.values.businessName.trim(),
        email: action.values.email.trim(),
        feeBps,
        feeFixedMinor,
      });
    },
    {
      onSuccess: async (_result, action, isCurrent) => {
        await invalidate();
        if (!isCurrent()) return;
        setFormError(null);
        if (action.kind === "onboard") onboardingForm.reset();
        else setProfileOpen(false);
      },
      onError: (error) => {
        if (error.message === "invalid-fee-schedule") {
          setFormError(t("errors.invalidFeeSchedule"));
          return;
        }
        const key = merchantErrorKey(merchantErrorCode(error));
        setFormError(key ? t(key) : t("errors.generic"));
      },
    },
  );

  function openProfileDialog(merchant: Merchant): void {
    setFormError(null);
    profileForm.setFieldValue("businessName", merchant.businessName);
    profileForm.setFieldValue("email", merchant.email);
    profileForm.setFieldValue("feeBps", String(merchant.feeBps));
    profileForm.setFieldValue("feeFixedMinor", String(merchant.feeFixedMinor));
    setProfileOpen(true);
  }

  return {
    onboardingForm,
    profileForm,
    profileOpen,
    setProfileOpen,
    formError,
    pending: mutation.isPending,
    openProfileDialog,
  };
}

export type MerchantProfileModel = ReturnType<typeof useMerchantProfile>;
