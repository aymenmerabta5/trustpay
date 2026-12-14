import type * as React from "react";
import { KeyboardAvoidingView, Platform, ScrollView } from "react-native";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { MerchantTranslator } from "../use-merchant-translations";
import { MerchantErrorAlert } from "./merchant-error-alert";

interface MerchantSheetProps {
  t: MerchantTranslator;
  open: boolean;
  onOpenChange(open: boolean): void;
  title: string;
  description: string;
  error: string | null;
  footer: React.ReactNode;
  children: React.ReactNode;
}

/** Keyboard-safe mobile dialog shell shared by the merchant forms. */
export function MerchantSheet({
  t,
  open,
  onOpenChange,
  title,
  description,
  error,
  footer,
  children,
}: MerchantSheetProps): React.JSX.Element {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent accessibilityLabel={title}>
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          className="gap-4"
        >
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
          <MerchantErrorAlert t={t} message={error} />
          <ScrollView
            keyboardShouldPersistTaps="handled"
            className="max-h-[60vh]"
            contentContainerClassName="gap-4"
          >
            {children}
          </ScrollView>
          <DialogFooter>{footer}</DialogFooter>
        </KeyboardAvoidingView>
      </DialogContent>
    </Dialog>
  );
}
