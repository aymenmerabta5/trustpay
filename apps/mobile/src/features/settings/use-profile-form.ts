"use client";
import { useState } from "react";
import { useForm as useAppForm } from "@tanstack/react-form";
import { createProfileSchema } from "@/lib/auth-validation";
import { useSurfaceTranslations } from "@/lib/translations";

import { useSettingsIdentityRefresh, useUpdateProfileMutation } from "./mutations";

export function useProfileForm(initialName: string) {
  const t = useSurfaceTranslations("settings");
  const [saved, setSaved] = useState(false);
  const mutation = useUpdateProfileMutation();
  const refreshSettingsIdentity = useSettingsIdentityRefresh();
  const form = useAppForm({
    defaultValues: { name: initialName },
    validators: {
      onSubmit: createProfileSchema({
        nameRequired: t("validation.nameRequired"),
        nameTooShort: t("validation.nameTooShort"),
        nameTooLong: t("validation.nameTooLong"),
      }),
    },
    onSubmit: async ({ value }) => {
      setSaved(false);
      const result = await mutation.run(value);
      if (result.status !== "success" || !result.isCurrent()) return;
      setSaved(true);
      refreshSettingsIdentity();
    },
  });
  return {
    form,
    error: mutation.error ? t("errors.profileUpdate") : null,
    success: saved,
  };
}
export type ProfileForm = ReturnType<typeof useProfileForm>;
