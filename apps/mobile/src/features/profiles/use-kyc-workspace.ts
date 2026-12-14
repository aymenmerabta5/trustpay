"use client";
import { useForm, useStore } from "@tanstack/react-form";
import { usePlatformI18n } from "@/lib/i18n";
import { useAuthOwnedMutation } from "@/hooks/use-auth-owned-mutation";
import { submitKycDocument } from "./mutations";
import {
  createProfilesTranslate,
  profileErrorKey,
  type KycDocumentType,
} from "./model";
import { useInvalidateTrustpayProfiles, useKycStatusQuery } from "./queries";

export interface KycFormValues {
  documentType: KycDocumentType;
  fileName: string;
  mimeType: string;
}

/**
 * Mobile has no file-picker/storage upload dependency yet, so submission
 * sends document metadata only (the frozen schema allows this); the web app
 * uploads the real file through the storage service first.
 */
export function useKycWorkspace() {
  const { locale } = usePlatformI18n();
  const t = createProfilesTranslate(locale);
  const invalidate = useInvalidateTrustpayProfiles();
  const kycQuery = useKycStatusQuery();

  const mutation = useAuthOwnedMutation(
    async (values: KycFormValues, isCurrent) => {
      await submitKycDocument({
        documentType: values.documentType,
        fileName: values.fileName.trim(),
        mimeType: values.mimeType.trim(),
      });
      void isCurrent;
    },
    {
      onSuccess: async (_result, _values, isCurrent) => {
        if (isCurrent()) await invalidate();
      },
    },
  );

  const form = useForm<KycFormValues>({
    defaultValues: {
      documentType: "passport",
      fileName: "id.pdf",
      mimeType: "application/pdf",
    },
    onSubmit: async ({ value }) => {
      await mutation.run(value);
    },
  });
  const { documentType, fileName, mimeType } = useStore(form.store, (state) => state.values);
  const errorKey = profileErrorKey(mutation.error) ?? profileErrorKey(kycQuery.error);
  return {
    status: kycQuery.data?.kycStatus ?? "not_submitted",
    documents: kycQuery.data?.documents ?? [],
    loading: kycQuery.isPending,
    pending: mutation.isPending,
    documentType,
    fileName,
    mimeType,
    setDocumentType: (value: KycDocumentType) => form.setFieldValue("documentType", value),
    setFileName: (value: string) => form.setFieldValue("fileName", value),
    setMimeType: (value: string) => form.setFieldValue("mimeType", value),
    error:
      mutation.error || kycQuery.error
        ? (errorKey ? t(errorKey) : t("genericError"))
        : null,
    submit: () => {
      void form.handleSubmit();
    },
  };
}

export type KycWorkspace = ReturnType<typeof useKycWorkspace>;
