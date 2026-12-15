import type * as React from "react";
import { useLocalSearchParams } from "expo-router";
import { useEmailFlowForm } from "./use-email-flow-form";
import { VerifyEmailNotice } from "./components/verify-email-form";

export function VerifyEmailScreen(): React.JSX.Element {
  const params = useLocalSearchParams<{ email?: string }>();
  const email = typeof params.email === "string" ? params.email : undefined;
  const state = useEmailFlowForm("verify-email", email);
  return <VerifyEmailNotice state={state} email={email} />;
}
