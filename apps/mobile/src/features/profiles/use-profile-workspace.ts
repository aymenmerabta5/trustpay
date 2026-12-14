"use client";
import { useForm, useStore } from "@tanstack/react-form";
import { usePlatformI18n } from "@/lib/i18n";
import { useAuthOwnedMutation } from "@/hooks/use-auth-owned-mutation";
import { setUsername, updateMyProfile } from "./mutations";
import {
  createProfilesTranslate,
  normalizeProfileLocale,
  profileErrorKey,
  type ProfileLocale,
} from "./model";
import { useInvalidateTrustpayProfiles, useMyProfileQuery } from "./queries";

export interface ProfileInitialValues {
  username: string;
  displayName: string;
  phone: string;
  locale: string;
  avatarSet: boolean;
}

export interface ProfileFormValues {
  username: string;
  displayName: string;
  phone: string;
  locale: ProfileLocale;
}

type ProfileAction = { kind: "save"; values: ProfileFormValues } | { kind: "clearAvatar" };

function normalizeUsernameInput(value: string): string {
  return value.trim().replace(/^@+/, "").toLowerCase();
}

export function useProfileWorkspace(initialProfile: ProfileInitialValues) {
  const { locale } = usePlatformI18n();
  const t = createProfilesTranslate(locale);
  const invalidate = useInvalidateTrustpayProfiles();
  const profileQuery = useMyProfileQuery();

  const mutation = useAuthOwnedMutation(
    async (action: ProfileAction, isCurrent) => {
      if (action.kind === "clearAvatar") {
        await updateMyProfile({ avatarStorageObjectId: null });
        return;
      }
      const { values } = action;
      const nextUsername = normalizeUsernameInput(values.username);
      if (nextUsername && nextUsername !== initialProfile.username) {
        await setUsername(nextUsername);
        if (!isCurrent()) return;
      }
      await updateMyProfile({
        displayName: values.displayName.trim() || undefined,
        phone: values.phone.trim() || undefined,
        locale: values.locale,
      });
    },
    {
      onSuccess: async (_result, _action, isCurrent) => {
        if (isCurrent()) await invalidate();
      },
    },
  );

  const form = useForm({
    defaultValues: {
      username: initialProfile.username,
      displayName: initialProfile.displayName,
      phone: initialProfile.phone,
      locale: normalizeProfileLocale(initialProfile.locale),
    } satisfies ProfileFormValues,
    onSubmit: async ({ value }) => {
      await mutation.run({ kind: "save", values: value });
    },
  });
  const {
    username,
    displayName,
    phone,
    locale: selectedLocale,
  } = useStore(form.store, (state) => state.values);
  const errorKey = profileErrorKey(mutation.error) ?? profileErrorKey(profileQuery.error);
  const currentProfile = profileQuery.data;
  return {
    username,
    displayName,
    phone,
    locale: selectedLocale,
    setUsername: (value: string) => form.setFieldValue("username", value),
    setDisplayName: (value: string) => form.setFieldValue("displayName", value),
    setPhone: (value: string) => form.setFieldValue("phone", value),
    setLocale: (value: ProfileLocale) => form.setFieldValue("locale", value),
    pending: mutation.isPending,
    saved: mutation.isSuccess,
    error: mutation.error ? (errorKey ? t(errorKey) : t("genericError")) : null,
    avatarSet: currentProfile
      ? currentProfile.avatarStorageObjectId !== null
      : initialProfile.avatarSet,
    clearAvatar: () => void mutation.run({ kind: "clearAvatar" }),
    save: () => {
      void form.handleSubmit();
    },
  };
}

export type ProfileWorkspace = ReturnType<typeof useProfileWorkspace>;
