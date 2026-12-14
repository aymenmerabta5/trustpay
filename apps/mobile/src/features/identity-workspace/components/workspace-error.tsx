import type * as React from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { useTranslations } from "@/lib/i18n";

interface WorkspaceReadRecovery {
  pending: boolean;
  retry(): void;
}

export function WorkspaceError({
  error,
  recovery,
}: {
  error: unknown;
  recovery?: WorkspaceReadRecovery | null;
}): React.JSX.Element | null {
  const t = useTranslations("workspace");
  if (!error) return null;
  return (
    <Alert variant="destructive" accessibilityRole="alert">
      <AlertTitle>{t(recovery ? "organizationsReadError" : "operationError")}</AlertTitle>
      <AlertDescription>
        {t(recovery ? "organizationsReadErrorDescription" : "operationErrorDescription")}
      </AlertDescription>
      {recovery ? (
        <Button
          variant="outline"
          size="sm"
          className="mt-3 self-start"
          disabled={recovery.pending}
          onPress={recovery.retry}
        >
          <Text>{t(recovery.pending ? "loading" : "retry")}</Text>
        </Button>
      ) : null}
    </Alert>
  );
}
