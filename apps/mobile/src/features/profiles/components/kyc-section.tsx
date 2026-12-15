"use client";
import type * as React from "react";
import { View } from "react-native";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/text";
import { usePlatformI18n } from "@/lib/i18n";
import {
  DOCUMENT_TYPE_KEYS,
  KYC_DOCUMENT_TYPES,
  createProfilesTranslate,
  kycDocumentStatusKey,
  kycStatusKey,
} from "../model";
import type { KycWorkspace } from "../use-kyc-workspace";

export function KycSectionView({
  status,
  documents,
  loading,
  pending,
  submitted,
  documentType,
  fileName,
  fileMissing,
  pickError,
  setDocumentType,
  pickDocument,
  error,
  retry,
  submit,
}: KycWorkspace): React.JSX.Element {
  const { locale } = usePlatformI18n();
  const t = createProfilesTranslate(locale);
  const verified = status === "verified";
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("kycTitle")}</CardTitle>
        <CardDescription>{t("kycDescription")}</CardDescription>
      </CardHeader>
      <CardContent className="gap-3">
        <View className="flex-row flex-wrap items-center gap-2">
          <Text className="text-sm font-medium">{t("kycStatusLabel")}</Text>
          <Badge variant={verified ? "default" : "secondary"}>{t(kycStatusKey(status))}</Badge>
        </View>
        {error ? (
          <Alert accessibilityRole="alert" variant="destructive">
            <AlertTitle>{t("errorTitle")}</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
        {error ? (
          <Button variant="outline" disabled={pending} onPress={retry}>
            {t("retry")}
          </Button>
        ) : null}
        {submitted ? (
          <Alert accessibilityRole="alert" accessibilityLiveRegion="polite">
            <AlertTitle>{t("documentSubmitted")}</AlertTitle>
          </Alert>
        ) : null}
        {loading ? (
          <Skeleton className="h-24 w-full" />
        ) : (
          <>
            {!verified ? (
              <>
                <Text className="text-sm font-medium">{t("documentTypeLabel")}</Text>
                <View accessibilityRole="radiogroup" className="flex-row flex-wrap gap-2">
                  {KYC_DOCUMENT_TYPES.map((value) => (
                    <Button
                      key={value}
                      size="sm"
                      variant={documentType === value ? "default" : "outline"}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: documentType === value }}
                      disabled={pending}
                      onPress={() => setDocumentType(value)}
                    >
                      {t(DOCUMENT_TYPE_KEYS[value])}
                    </Button>
                  ))}
                </View>
                <Text className="text-sm font-medium">{t("documentFileLabel")}</Text>
                <Button variant="outline" disabled={pending} onPress={() => void pickDocument()}>
                  {t("chooseDocument")}
                </Button>
                {fileName ? (
                  <Text className="text-sm text-muted-foreground">{fileName}</Text>
                ) : (
                  <Text className="text-sm text-muted-foreground">{t("noDocumentChosen")}</Text>
                )}
                {fileMissing ? (
                  <Text accessibilityRole="alert" className="text-sm text-destructive">
                    {t("invalidDocument")}
                  </Text>
                ) : null}
                {pickError ? (
                  <Text accessibilityRole="alert" className="text-sm text-destructive">
                    {t("pickError")}
                  </Text>
                ) : null}
                <Button disabled={pending} isLoading={pending} onPress={submit}>
                  {t(pending ? "documentSubmitting" : "documentSubmit")}
                </Button>
              </>
            ) : null}
            <Text className="text-sm font-medium">{t("documentsTitle")}</Text>
            {documents.length === 0 ? (
              <Text className="text-sm text-muted-foreground">{t("documentsEmpty")}</Text>
            ) : (
              documents.map((document) => (
                <View key={document.id} className="gap-1 rounded-lg border border-border p-3">
                  <Text className="text-sm" numberOfLines={1}>
                    {document.fileName}
                  </Text>
                  <View className="flex-row flex-wrap items-center gap-2">
                    <Badge variant="secondary">
                      {t(
                        DOCUMENT_TYPE_KEYS[
                          document.documentType as keyof typeof DOCUMENT_TYPE_KEYS
                        ] ?? "docTypePassport",
                      )}
                    </Badge>
                    <Badge variant="outline">{t(kycDocumentStatusKey(document.status))}</Badge>
                  </View>
                  {document.reviewNote ? (
                    <Text className="text-sm text-muted-foreground">{document.reviewNote}</Text>
                  ) : null}
                </View>
              ))
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
