"use client";
import { useState } from "react";
import { View } from "react-native";
import * as Clipboard from "expo-clipboard";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Text } from "@/components/ui/text";
import type { useDeveloperT } from "../use-developer-translations";
import type { RevealedSecret } from "../use-developer-workspace";

export function SecretDialog({
  secret,
  onDismiss,
  t,
}: {
  secret: RevealedSecret | null;
  onDismiss(): void;
  t: ReturnType<typeof useDeveloperT>;
}): React.JSX.Element {
  const [copied, setCopied] = useState(false);
  const close = () => {
    setCopied(false);
    onDismiss();
  };
  return (
    <Dialog
      open={secret !== null}
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent accessibilityLabel={t("secretTitle")} className="gap-4">
        <DialogHeader>
          <DialogTitle>{t("secretTitle")}</DialogTitle>
          <DialogDescription>{secret?.label}</DialogDescription>
        </DialogHeader>
        <View className="gap-3">
          <Text
            selectable
            className="rounded-md border border-border bg-muted p-3 font-mono text-xs"
          >
            {secret?.value}
          </Text>
          <Text className="text-sm text-muted-foreground">{t("secretNote")}</Text>
          {copied ? (
            <Text accessibilityRole="alert" className="text-sm text-primary">
              {t("secretCopied")}
            </Text>
          ) : null}
        </View>
        <DialogFooter>
          <Button
            variant="outline"
            onPress={() => {
              void Clipboard.setStringAsync(secret?.value ?? "").then(() => setCopied(true));
            }}
          >
            <Text>{t("secretCopy")}</Text>
          </Button>
          <Button onPress={close}>
            <Text>{t("secretDismiss")}</Text>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
