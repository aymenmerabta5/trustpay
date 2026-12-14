"use client";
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

export interface ConfirmRequest {
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel: string;
  destructive?: boolean;
  onConfirm(): void;
}

/** Cross-platform confirmation sheet (React Native's Alert is a no-op on web). */
export function ConfirmDialog({
  request,
  onDismiss,
}: {
  request: ConfirmRequest | null;
  onDismiss(): void;
}): React.JSX.Element {
  return (
    <Dialog
      open={request !== null}
      onOpenChange={(open) => {
        if (!open) onDismiss();
      }}
    >
      <DialogContent accessibilityLabel={request?.title}>
        <DialogHeader>
          <DialogTitle>{request?.title}</DialogTitle>
          <DialogDescription>{request?.description}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onPress={onDismiss}>
            <Text>{request?.cancelLabel}</Text>
          </Button>
          <Button
            variant={request?.destructive ? "destructive" : "default"}
            onPress={() => {
              request?.onConfirm();
              onDismiss();
            }}
          >
            <Text>{request?.confirmLabel}</Text>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
