"use client";
import type * as React from "react";
import { useEmailFlowForm } from "./use-email-flow-form";
import { VerifyEmailNotice } from "./components/verify-email-form";
export function VerifyEmailScreen({ email }: { email?: string }): React.JSX.Element {
  const state = useEmailFlowForm("verify-email", email);
  return <VerifyEmailNotice state={state} email={email} />;
}
