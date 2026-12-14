"use client";

import type * as React from "react";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { AuthDivider } from "./oauth-buttons";
import { SignInMethods } from "./sign-in-methods";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { FieldGroup } from "@/components/ui/field";
import { Form } from "@/components/ui/form";
import { useSurfaceTranslations } from "@/lib/translations";
import type { SignInFormState } from "../types";

export function SignInForm({ state }: { state: SignInFormState }): React.JSX.Element {
  const t = useSurfaceTranslations("auth");
  const { form, error, methods } = state;
  return (
    <div className="flex flex-col">
      <header className="flex flex-col gap-2.5">
        <h1 className="text-[2rem] font-semibold leading-[1.05] tracking-[-0.035em] text-balance sm:text-[2.4rem]">
          {t("signIn.title")}
        </h1>
        <p className="max-w-[38ch] text-[15px] leading-6 text-muted-foreground">
          {t("signIn.description")}
        </p>
      </header>

      {error ? (
        <Alert variant="destructive" className="mt-6">
          <AlertTitle>{t("signIn.errorTitle")}</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      <div className="mt-7">
        <SignInMethods state={methods} />
      </div>

      <div className="my-6">
        <AuthDivider label={t("signIn.or")} />
      </div>

      <form.AppForm>
        <Form form={form} className="flex flex-col gap-4">
          <FieldGroup className="gap-5">
            <form.AppField name="email">
              {(field) => (
                <field.TextField
                  type="email"
                  label={t("signIn.emailLabel")}
                  placeholder={t("signIn.emailPlaceholder")}
                  autoComplete="email"
                  required
                />
              )}
            </form.AppField>
            <form.AppField name="password">
              {(field) => (
                <field.PasswordField
                  label={t("signIn.passwordLabel")}
                  autoComplete="current-password"
                  required
                  minLength={8}
                  maxLength={64}
                />
              )}
            </form.AppField>
          </FieldGroup>

          <div className="-mt-1 flex justify-end">
            <Link
              href="/auth/forgot-password"
              className="rounded-sm text-[13px] font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              {t("signIn.forgotPassword")}
            </Link>
          </div>

          <form.SubmitButton
            disabled={methods.pending}
            className="mt-1 h-11 w-full text-[15px]"
            pendingLabel={t("signIn.submitting")}
          >
            {t("signIn.submit")}
          </form.SubmitButton>

          <p className="flex items-start gap-2 text-xs leading-5 text-muted-foreground">
            <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-brand" aria-hidden />
            {t("signIn.securityNote")}
          </p>
        </Form>
      </form.AppForm>

      <footer className="mt-8 flex flex-col gap-3 border-t border-border/70 pt-6">
        <p className="text-sm text-muted-foreground">
          {t("signIn.createAccountPrompt")}{" "}
          <Link
            href="/auth/sign-up"
            className="rounded-sm font-medium text-foreground underline decoration-border underline-offset-4 transition-colors hover:decoration-current focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            {t("signIn.createAccountLink")}
          </Link>
        </p>
        <div className="flex items-center gap-3 text-xs text-muted-foreground">
          <Link
            href="/auth/magic-link"
            className="rounded-sm underline-offset-4 transition-colors hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            {t("signIn.magicLink")}
          </Link>
          <span aria-hidden className="h-3 w-px bg-border" />
          <Link
            href="/auth/verify-email"
            className="rounded-sm underline-offset-4 transition-colors hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            {t("signIn.verifyEmail")}
          </Link>
        </div>
      </footer>
    </div>
  );
}
