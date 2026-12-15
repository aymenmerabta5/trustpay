"use client";
import { useState } from "react";
import { useForm, useStore } from "@tanstack/react-form";
import { usePlatformI18n } from "@/lib/i18n";
import { useAuthOwnedMutation } from "@/hooks/use-auth-owned-mutation";
import { pickKycDocument } from "./document-picker";
import { submitKycDocument } from "./mutations";
import { createProfilesTranslate, profileErrorKey, type KycDocumentType } from "./model";
import { useInvalidateTrustpayProfiles, useKycStatusQuery } from "./queries";

interface KycFormValues {
  documentType: KycDocumentType;
  fileName: string;
  mimeType: string;
}

interface KycDocumentSelection {
  name: string;
  mimeType: string;
}

export function useKycWorkspace() {
  const { locale } = usePlatformI18n();
  const t = createProfilesTranslate(locale);
  const invalidate = useInvalidateTrustpayProfiles();
  const kycQuery = useKycStatusQuery();
  const [document, setDocument] = useState<KycDocumentSelection | null>(null);
  const [fileMissing, setFileMissing] = useState(false);
  const [pickError, setPickError] = useState(false);

  const mutation = useAuthOwnedMutation(
    async (values: KycFormValues) => {
      await submitKycDocument({
        documentType: values.documentType,
        fileName: values.fileName,
        mimeType: values.mimeType,
      });
    },
    {
      onSuccess: async (_result, _values, isCurrent) => {
        if (!isCurrent()) return;
        setDocument(null);
        setFileMissing(false);
        await invalidate();
      },
    },
  );

  const form = useForm({
    defaultValues: { documentType: "passport" } as { documentType: KycDocumentType },
    onSubmit: async ({ value }) => {
      if (!document) {
        setFileMissing(true);
        return;
      }
      await mutation.run({
        documentType: value.documentType,
        fileName: document.name,
        mimeType: document.mimeType,
      });
    },
  });
  const { documentType } = useStore(form.store, (state) => state.values);
  const errorKey = profileErrorKey(mutation.error) ?? profileErrorKey(kycQuery.error);
  return {
    status: kycQuery.data?.kycStatus ?? "not_submitted",
    documents: kycQuery.data?.documents ?? [],
    loading: kycQuery.isPending,
    pending: mutation.isPending,
    submitted: mutation.isSuccess,
    documentType,
    fileName: document?.name ?? null,
    fileMissing,
    pickError,
    setDocumentType: (value: KycDocumentType) => form.setFieldValue("documentType", value),
    pickDocument: async () => {
      try {
        const picked = await pickKycDocument();
        if (!picked) return;
        setDocument(picked);
        setFileMissing(false);
        setPickError(false);
      } catch {
        setPickError(true);
      }
    },
    error: mutation.error || kycQuery.error ? (errorKey ? t(errorKey) : t("genericError")) : null,
    retry: () => {
      mutation.reset();
      void kycQuery.refetch();
    },
    submit: () => {
      void form.handleSubmit();
    },
  };
}

export type KycWorkspace = ReturnType<typeof useKycWorkspace>;
