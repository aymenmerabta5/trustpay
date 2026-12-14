"use client";

import type * as React from "react";
import { useSurfaceTranslations } from "@/lib/translations";
import { useSignInForm } from "./use-sign-in-form";
import { AuthFrame } from "./components/auth-frame";
import { AuthLedgerPanel } from "./components/auth-ledger-panel";
import { SignInForm } from "./components/sign-in-form";

export function SignInScreen(): React.JSX.Element {
  const t = useSurfaceTranslations("auth");
  const state = useSignInForm();
  return (
    <AuthFrame
      backLabel={t("signIn.backHome")}
      aside={
        <AuthLedgerPanel
          title={t("signIn.asideTitle")}
          description={t("signIn.asideDescription")}
        />
      }
    >
      <SignInForm state={state} />
    </AuthFrame>
  );
}
