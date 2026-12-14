"use client";
import * as React from "react";
import { useTranslations } from "next-intl";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAppForm } from "@/components/ui/form";
import { useAuthOwnedMutation } from "@/hooks/use-auth-owned-mutation";
import { fileToBase64, submitKycDocument, uploadStorageObject, type KycDocumentType } from "./mutations";
import { profileErrorKey } from "./model";
import { invalidateTrustpayProfiles, useKycStatusQuery } from "./queries";

export interface KycFormValues {
  documentType: KycDocumentType;
}

export function useKycWorkspace() {
  const t = useTranslations("profiles");
  const queryClient = useQueryClient();
  const kycQuery = useKycStatusQuery();
  const [documentFile, setDocumentFile] = React.useState<File | null>(null);
  const [fileMissing, setFileMissing] = React.useState(false);

  const mutation = useAuthOwnedMutation(
    async (action: { kind: "submit"; documentType: KycDocumentType }, isCurrent) => {
      if (!documentFile) throw new Error("PROFILE_KYC_DOCUMENT_INVALID");
      const uploaded = await uploadStorageObject({
        base64: await fileToBase64(documentFile),
        mimeType: documentFile.type || "application/pdf",
        originalName: documentFile.name,
      });
      if (!isCurrent()) return;
      await submitKycDocument({
        documentType: action.documentType,
        fileName: documentFile.name,
        mimeType: documentFile.type || uploaded.mimeType,
        storageObjectId: uploaded.id,
      });
    },
    {
      onSuccess: async (_result, _action, isCurrent) => {
        if (!isCurrent()) return;
        setDocumentFile(null);
        setFileMissing(false);
        await invalidateTrustpayProfiles(queryClient);
        toast.success(t("documentSubmitted"));
      },
    },
  );

  const form = useAppForm({
    defaultValues: { documentType: "passport" } satisfies KycFormValues,
    onSubmit: async ({ value }) => {
      if (!documentFile) {
        setFileMissing(true);
        return;
      }
      await mutation.run({ kind: "submit", documentType: value.documentType });
    },
  });

  const errorKey = profileErrorKey(mutation.error) ?? profileErrorKey(kycQuery.error);
  return {
    form,
    status: kycQuery.data?.kycStatus ?? "not_submitted",
    documents: kycQuery.data?.documents ?? [],
    loading: kycQuery.isPending,
    pending: mutation.isPending,
    fileMissing,
    fileName: documentFile?.name ?? null,
    error:
      mutation.error || kycQuery.error
        ? (errorKey ? t(errorKey) : t("genericError"))
        : null,
    onDocumentFile(file: File | null) {
      setDocumentFile(file);
      if (file) setFileMissing(false);
    },
    retry() {
      mutation.reset();
      void kycQuery.refetch();
    },
  };
}

export type KycWorkspace = ReturnType<typeof useKycWorkspace>;
