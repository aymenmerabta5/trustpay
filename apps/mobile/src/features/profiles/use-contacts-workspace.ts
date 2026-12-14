"use client";
import { useForm, useStore } from "@tanstack/react-form";
import { usePlatformI18n } from "@/lib/i18n";
import { useAuthOwnedMutation } from "@/hooks/use-auth-owned-mutation";
import {
  blockContact,
  createContact,
  removeContact,
  unblockContact,
  updateContact,
} from "./mutations";
import { createProfilesTranslate, profileErrorKey } from "./model";
import {
  useContactsQuery,
  useInvalidateTrustpayProfiles,
  useRecentContactsQuery,
  type ContactItem,
} from "./queries";

export interface ContactFormValues {
  identifier: string;
  label: string;
  isTrusted: boolean;
}

type ContactAction =
  | { kind: "create"; values: ContactFormValues }
  | { kind: "toggleTrusted"; contact: ContactItem }
  | { kind: "remove"; contactId: string }
  | { kind: "block"; contactUserId: string }
  | { kind: "unblock"; contactUserId: string };

export function useContactsWorkspace() {
  const { locale } = usePlatformI18n();
  const t = createProfilesTranslate(locale);
  const invalidate = useInvalidateTrustpayProfiles();
  const contactsQuery = useContactsQuery();
  const recentsQuery = useRecentContactsQuery();

  const mutation = useAuthOwnedMutation(
    async (action: ContactAction) => {
      switch (action.kind) {
        case "create":
          await createContact({
            identifier: action.values.identifier.trim(),
            label: action.values.label.trim() || undefined,
            isTrusted: action.values.isTrusted,
          });
          break;
        case "toggleTrusted":
          await updateContact({
            contactId: action.contact.id,
            isTrusted: !action.contact.isTrusted,
          });
          break;
        case "remove":
          await removeContact(action.contactId);
          break;
        case "block":
          await blockContact(action.contactUserId);
          break;
        case "unblock":
          await unblockContact(action.contactUserId);
          break;
      }
    },
    {
      onSuccess: async () => {
        await invalidate();
      },
    },
  );

  const form = useForm({
    defaultValues: { identifier: "", label: "", isTrusted: false } as ContactFormValues,
    onSubmit: async ({ value }) => {
      if (!value.identifier.trim()) return;
      const outcome = await mutation.run({ kind: "create", values: value });
      if (outcome.status === "success") form.reset();
    },
  });
  const { identifier, label, isTrusted } = useStore(form.store, (state) => state.values);
  const errorKey =
    profileErrorKey(mutation.error) ??
    profileErrorKey(contactsQuery.error) ??
    profileErrorKey(recentsQuery.error);
  const hasError = Boolean(mutation.error || contactsQuery.error || recentsQuery.error);
  return {
    identifier,
    label,
    isTrusted,
    setIdentifier: (value: string) => form.setFieldValue("identifier", value),
    setLabel: (value: string) => form.setFieldValue("label", value),
    setIsTrusted: (value: boolean) => form.setFieldValue("isTrusted", value),
    contacts: contactsQuery.data?.items ?? [],
    recents: recentsQuery.data?.items ?? [],
    loading: contactsQuery.isPending,
    pending: mutation.isPending,
    error: hasError ? (errorKey ? t(errorKey) : t("genericError")) : null,
    add: () => {
      void form.handleSubmit();
    },
    toggleTrusted(contact: ContactItem) {
      void mutation.run({ kind: "toggleTrusted", contact });
    },
    remove(contactId: string) {
      void mutation.run({ kind: "remove", contactId });
    },
    block(contactUserId: string) {
      void mutation.run({ kind: "block", contactUserId });
    },
    unblock(contactUserId: string) {
      void mutation.run({ kind: "unblock", contactUserId });
    },
    refreshing: contactsQuery.isRefetching || recentsQuery.isRefetching,
    refresh: () => {
      void contactsQuery.refetch();
      void recentsQuery.refetch();
    },
    retry: () => {
      mutation.reset();
      void contactsQuery.refetch();
      void recentsQuery.refetch();
    },
  };
}

export type ContactsWorkspace = ReturnType<typeof useContactsWorkspace>;
