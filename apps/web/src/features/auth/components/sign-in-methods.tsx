"use client";
import type * as React from "react";
import { Fingerprint } from "lucide-react";
import { AuthOAuthButtons } from "./oauth-buttons";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useSurfaceTranslations } from "@/lib/translations";
import type { AuthMethodsState } from "../types";

export function SignInMethods({
  state,
  disabled = false,
}: {
  state: AuthMethodsState;
  disabled?: boolean;
}): React.JSX.Element {
  const t = useSurfaceTranslations("auth");
  return (
    <div className="flex flex-col gap-2.5">
      {state.error ? (
        <Alert variant="destructive" className="mb-1">
          <AlertTitle>{t("signIn.errorTitle")}</AlertTitle>
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      ) : null}
      <AuthOAuthButtons
        googleLabel={t("signIn.oauthGoogle")}
        githubLabel={t("signIn.oauthGitHub")}
        onSelect={state.onOAuth}
        disabled={disabled || state.pending}
      />
      <Button
        type="button"
        variant="outline"
        className="h-10 w-full gap-2 text-muted-foreground hover:text-foreground"
        disabled={disabled || state.pending}
        onClick={() => void state.onPasskey()}
      >
        <Fingerprint className="size-4" aria-hidden />
        {t("signIn.passkey")}
      </Button>
    </div>
  );
}
