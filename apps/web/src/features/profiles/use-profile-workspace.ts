"use client";
import * as React from "react";
import { useTranslations } from "next-intl";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAppForm } from "@/components/ui/form";
import { useAuthOwnedMutation } from "@/hooks/use-auth-owned-mutation";
import { fileToBase64, setUsername, updateMyProfile, uploadStorageObject } from "./mutations";
import { profileErrorKey } from "./model";
import { invalidateTrustpayProfiles, useMyProfileQuery, type UserProfile } from "./queries";

export interface ProfileFormValues {
  username: string;
  displayName: string;
  phone: string;
  locale: "en" | "fr" | "ar";
}

type ProfileAction =
  | { kind: "save"; values: ProfileFormValues }
  | { kind: "clearAvatar" };

function normalizeUsernameInput(value: string): string {
  return value.trim().replace(/^@+/, "").toLowerCase();
}

export function useProfileWorkspace(initialProfile: UserProfile) {
  const t = useTranslations("profiles");
  const queryClient = useQueryClient();
  const profileQuery = useMyProfileQuery();
  const [avatarFile, setAvatarFile] = React.useState<File | null>(null);

  const mutation = useAuthOwnedMutation(
    async (action: ProfileAction, isCurrent) => {
      if (action.kind === "clearAvatar") {
        await updateMyProfile({ avatarStorageObjectId: null });
        return;
      }
      const { values } = action;
      const nextUsername = normalizeUsernameInput(values.username);
      if (nextUsername && nextUsername !== (initialProfile.username ?? "")) {
        await setUsername(nextUsername);
        if (!isCurrent()) return;
      }
      let avatarStorageObjectId: string | undefined;
      if (avatarFile) {
        const uploaded = await uploadStorageObject({
          base64: await fileToBase64(avatarFile),
          mimeType: avatarFile.type || "image/png",
          originalName: avatarFile.name,
        });
        avatarStorageObjectId = uploaded.id;
        if (!isCurrent()) return;
      }
      await updateMyProfile({
        displayName: values.displayName.trim() || undefined,
        phone: values.phone.trim() || undefined,
        locale: values.locale,
        avatarStorageObjectId,
      });
    },
    {
      onSuccess: async (_result, action, isCurrent) => {
        if (!isCurrent()) return;
        await invalidateTrustpayProfiles(queryClient);
        if (action.kind === "save") {
          setAvatarFile(null);
          toast.success(t("saved"));
        }
      },
    },
  );

  const form = useAppForm({
    defaultValues: {
      username: initialProfile.username ?? "",
      displayName: initialProfile.displayName ?? "",
      phone: initialProfile.phone ?? "",
      locale:
        initialProfile.locale === "fr" || initialProfile.locale === "ar"
          ? initialProfile.locale
          : "en",
    } satisfies ProfileFormValues,
    onSubmit: async ({ value }) => {
      await mutation.run({ kind: "save", values: value });
    },
  });

  const errorKey = profileErrorKey(mutation.error) ?? profileErrorKey(profileQuery.error);
  return {
    form,
    pending: mutation.isPending,
    loading: profileQuery.isPending,
    saved: mutation.isSuccess,
    error: mutation.error ? (errorKey ? t(errorKey) : t("genericError")) : null,
    avatarFileName: avatarFile?.name ?? null,
    avatarSet: (profileQuery.data ?? initialProfile).avatarStorageObjectId !== null,
    onAvatarFile(file: File | null) {
      setAvatarFile(file);
    },
    clearAvatar() {
      void mutation.run({ kind: "clearAvatar" });
    },
  };
}

export type ProfileWorkspace = ReturnType<typeof useProfileWorkspace>;
