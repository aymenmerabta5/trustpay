"use client";

import type * as React from "react";
import { useSurfaceTranslations } from "@/lib/translations";
import { useSignUpForm } from "./use-sign-up-form";
import { AuthFrame } from "./components/auth-frame";
import { AuthLedgerPanel } from "./components/auth-ledger-panel";
import { SignUpForm } from "./components/sign-up-form";

export function SignUpScreen(): React.JSX.Element {
  const t = useSurfaceTranslations("auth");
  const state = useSignUpForm();
  return (
    <AuthFrame
      backLabel={t("signUp.backHome")}
      aside={
        <AuthLedgerPanel
          title={t("signUp.asideTitle")}
          description={t("signUp.asideDescription")}
        />
      }
    >
      <SignUpForm state={state} />
    </AuthFrame>
  );
}
