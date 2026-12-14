"use client";
import type * as React from "react";
import { useTranslations } from "next-intl";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Form } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { KYC_DOCUMENT_TYPES, kycDocumentStatusKey, kycStatusKey } from "../model";
import type { KycWorkspace } from "../use-kyc-workspace";

const DOCUMENT_TYPE_KEYS = {
  passport: "docTypePassport",
  id_card: "docTypeIdCard",
  drivers_license: "docTypeDriversLicense",
  selfie: "docTypeSelfie",
  proof_of_address: "docTypeProofOfAddress",
} as const;

export function KycView({
  form,
  status,
  documents,
  loading,
  pending,
  fileMissing,
  fileName,
  error,
  onDocumentFile,
  retry,
}: KycWorkspace): React.JSX.Element {
  const t = useTranslations("profiles");
  const options = KYC_DOCUMENT_TYPES.map((value) => ({
    value,
    label: t(DOCUMENT_TYPE_KEYS[value]),
  }));
  const verified = status === "verified";
  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">{t("kycTitle")}</CardTitle>
        <CardDescription className="max-w-[65ch]">{t("kycDescription")}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium">{t("kycStatusLabel")}</span>
          <Badge variant={verified ? "default" : "secondary"}>{t(kycStatusKey(status))}</Badge>
        </div>
        {error ? (
          <Alert variant="destructive" role="alert">
            <AlertTitle>{t("errorTitle")}</AlertTitle>
            <AlertDescription className="flex flex-col items-start gap-3">
              {error}
              <Button type="button" size="sm" variant="outline" disabled={pending} onClick={retry}>
                {t("retry")}
              </Button>
            </AlertDescription>
          </Alert>
        ) : null}
        {loading ? (
          <Skeleton className="h-24 w-full" />
        ) : (
          <>
            {!verified ? (
              <form.AppForm>
                <Form form={form} className="flex max-w-xl flex-col gap-5">
                  <FieldGroup>
                    <form.AppField name="documentType">
                      {(field) => (
                        <field.SelectField
                          label={t("documentTypeLabel")}
                          options={options}
                          disabled={pending}
                        />
                      )}
                    </form.AppField>
                    <Field>
                      <FieldLabel htmlFor="trustpay-kyc-file">{t("documentFileLabel")}</FieldLabel>
                      <Input
                        id="trustpay-kyc-file"
                        type="file"
                        accept="image/*,.pdf,application/pdf"
                        disabled={pending}
                        onChange={(event) => onDocumentFile(event.target.files?.[0] ?? null)}
                      />
                      {fileName ? (
                        <p className="text-sm text-muted-foreground" dir="auto">
                          {fileName}
                        </p>
                      ) : null}
                      {fileMissing ? (
                        <p role="alert" className="text-sm text-destructive">
                          {t("invalidDocument")}
                        </p>
                      ) : null}
                    </Field>
                  </FieldGroup>
                  <form.SubmitButton
                    className="w-auto self-start"
                    pendingLabel={t("documentSubmitting")}
                  >
                    {t("documentSubmit")}
                  </form.SubmitButton>
                </Form>
              </form.AppForm>
            ) : null}
            <section aria-label={t("documentsTitle")} className="flex flex-col gap-2">
              <h3 className="text-sm font-medium">{t("documentsTitle")}</h3>
              {documents.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t("documentsEmpty")}</p>
              ) : (
                documents.map((document) => (
                  <div
                    key={document.id}
                    className="flex flex-wrap items-center gap-2 rounded-lg border border-border px-3 py-2"
                  >
                    <span className="min-w-0 flex-1 truncate text-sm" dir="auto">
                      {document.fileName}
                    </span>
                    <Badge variant="secondary">
                      {t(
                        DOCUMENT_TYPE_KEYS[
                          document.documentType as keyof typeof DOCUMENT_TYPE_KEYS
                        ] ?? "docTypePassport",
                      )}
                    </Badge>
                    <Badge variant="outline">{t(kycDocumentStatusKey(document.status))}</Badge>
                    {document.reviewNote ? (
                      <span className="w-full text-sm text-muted-foreground" dir="auto">
                        {document.reviewNote}
                      </span>
                    ) : null}
                  </div>
                ))
              )}
            </section>
          </>
        )}
      </CardContent>
    </Card>
  );
}
