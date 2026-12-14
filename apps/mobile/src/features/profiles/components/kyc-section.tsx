"use client";
import type * as React from "react";
import { Text, View } from "react-native";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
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
  documentType,
  fileName,
  mimeType,
  setDocumentType,
  setFileName,
  setMimeType,
  error,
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
          <Alert variant="destructive">
            <AlertTitle>{t("errorTitle")}</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
        {loading ? (
          <Skeleton className="h-24 w-full" />
        ) : (
          <>
            {!verified ? (
              <>
                <Text className="text-sm font-medium">{t("documentTypeLabel")}</Text>
                <View className="flex-row flex-wrap gap-2">
                  {KYC_DOCUMENT_TYPES.map((value) => (
                    <Button
                      key={value}
                      size="sm"
                      variant={documentType === value ? "default" : "outline"}
                      disabled={pending}
                      onPress={() => setDocumentType(value)}
                    >
                      {t(DOCUMENT_TYPE_KEYS[value])}
                    </Button>
                  ))}
                </View>
                <Text className="text-sm font-medium">{t("documentFileLabel")}</Text>
                <Input value={fileName} onChangeText={setFileName} editable={!pending} />
                <Input value={mimeType} onChangeText={setMimeType} editable={!pending} />
                <Button disabled={pending || !fileName.trim()} isLoading={pending} onPress={submit}>
                  {t("documentSubmit")}
                </Button>
              </>
            ) : null}
            <Text className="text-sm font-medium">{t("documentsTitle")}</Text>
            {documents.length === 0 ? (
              <Text className="text-sm text-muted-foreground">{t("documentsEmpty")}</Text>
            ) : (
              documents.map((document) => (
                <View key={document.id} className="flex-row flex-wrap items-center gap-2">
                  <Text className="flex-1 text-sm">{document.fileName}</Text>
                  <Badge variant="outline">{t(kycDocumentStatusKey(document.status))}</Badge>
                </View>
              ))
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
