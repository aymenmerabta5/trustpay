"use client";
import { useForm, useStore } from "@tanstack/react-form";
import { usePlatformI18n } from "@/lib/i18n";
import { useAuthOwnedMutation } from "@/hooks/use-auth-owned-mutation";
import { setUsername, updateMyProfile } from "./mutations";
import { createProfilesTranslate, profileErrorKey } from "./model";
import { useInvalidateTrustpayProfiles, useMyProfileQuery } from "./queries";

export interface ProfileInitialValues {
  username: string;
  displayName: string;
  phone: string;
}

export interface ProfileFormValues {
  username: string;
  displayName: string;
  phone: string;
}

function normalizeUsernameInput(value: string): string {
  return value.trim().replace(/^@+/, "").toLowerCase();
}

export function useProfileWorkspace(initialProfile: ProfileInitialValues) {
  const { locale } = usePlatformI18n();
  const t = createProfilesTranslate(locale);
  const invalidate = useInvalidateTrustpayProfiles();
  const profileQuery = useMyProfileQuery();

  const mutation = useAuthOwnedMutation(
    async (values: ProfileFormValues, isCurrent) => {
      const nextUsername = normalizeUsernameInput(values.username);
      if (nextUsername && nextUsername !== initialProfile.username) {
        await setUsername(nextUsername);
        if (!isCurrent()) return;
      }
      await updateMyProfile({
        displayName: values.displayName.trim() || undefined,
        phone: values.phone.trim() || undefined,
      });
    },
    {
      onSuccess: async (_result, _values, isCurrent) => {
        if (isCurrent()) await invalidate();
      },
    },
  );

  const form = useForm({
    defaultValues: {
      username: initialProfile.username,
      displayName: initialProfile.displayName,
      phone: initialProfile.phone,
    } satisfies ProfileFormValues,
    onSubmit: async ({ value }) => {
      await mutation.run(value);
    },
  });
  const { username, displayName, phone } = useStore(form.store, (state) => state.values);
  const errorKey = profileErrorKey(mutation.error) ?? profileErrorKey(profileQuery.error);
  return {
    username,
    displayName,
    phone,
    setUsername: (value: string) => form.setFieldValue("username", value),
    setDisplayName: (value: string) => form.setFieldValue("displayName", value),
    setPhone: (value: string) => form.setFieldValue("phone", value),
    pending: mutation.isPending,
    saved: mutation.isSuccess,
    error: mutation.error ? (errorKey ? t(errorKey) : t("genericError")) : null,
    save: () => {
      void form.handleSubmit();
    },
  };
}

export type ProfileWorkspace = ReturnType<typeof useProfileWorkspace>;
