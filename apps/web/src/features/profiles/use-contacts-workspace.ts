"use client";
import { useTranslations } from "next-intl";
import { useQueryClient } from "@tanstack/react-query";
import { useAppForm } from "@/components/ui/form";
import { useAuthOwnedMutation } from "@/hooks/use-auth-owned-mutation";
import {
  blockContact,
  createContact,
  removeContact,
  unblockContact,
  updateContact,
} from "./mutations";
import { profileErrorKey } from "./model";
import { useContactsQuery, useRecentContactsQuery, invalidateTrustpayProfiles } from "./queries";
import type { ContactItem as ContactRow } from "./queries";

export interface ContactFormValues {
  identifier: string;
  label: string;
  isTrusted: boolean;
}

type ContactAction =
  | { kind: "create"; values: ContactFormValues }
  | { kind: "toggleTrusted"; contact: ContactRow }
  | { kind: "remove"; contactId: string }
  | { kind: "block"; contactUserId: string }
  | { kind: "unblock"; contactUserId: string };

export function useContactsWorkspace() {
  const t = useTranslations("profiles");
  const queryClient = useQueryClient();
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
        await invalidateTrustpayProfiles(queryClient);
      },
    },
  );

  const form = useAppForm({
    defaultValues: { identifier: "", label: "", isTrusted: false } satisfies ContactFormValues,
    onSubmit: async ({ value }) => {
      if (!value.identifier.trim()) return;
      const outcome = await mutation.run({ kind: "create", values: value });
      if (outcome.status === "success") {
        form.reset();
      }
    },
  });

  const errorKey =
    profileErrorKey(mutation.error) ??
    profileErrorKey(contactsQuery.error) ??
    profileErrorKey(recentsQuery.error);
  const hasError = Boolean(mutation.error || contactsQuery.error || recentsQuery.error);
  return {
    form,
    contacts: contactsQuery.data?.items ?? [],
    recents: recentsQuery.data?.items ?? [],
    loading: contactsQuery.isPending,
    pending: mutation.isPending,
    error: hasError ? (errorKey ? t(errorKey) : t("genericError")) : null,
    toggleTrusted(contact: ContactRow) {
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
    retry() {
      mutation.reset();
      void contactsQuery.refetch();
      void recentsQuery.refetch();
    },
  };
}

export type ContactsWorkspace = ReturnType<typeof useContactsWorkspace>;
