"use client";

import type * as React from "react";
import Link from "next/link";
import { AuthDivider, AuthOAuthButtons } from "./oauth-buttons";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { FieldGroup } from "@/components/ui/field";
import { Form } from "@/components/ui/form";
import { useSurfaceTranslations } from "@/lib/translations";
import type { SignUpFormState } from "../types";

export function SignUpForm({ state }: { state: SignUpFormState }): React.JSX.Element {
  const t = useSurfaceTranslations("auth");
  const { form, error, methods } = state;
  return (
    <div className="flex flex-col">
      <header className="flex flex-col gap-2.5">
        <h1 className="text-[2rem] font-semibold leading-[1.05] tracking-[-0.035em] text-balance sm:text-[2.4rem]">
          {t("signUp.title")}
        </h1>
        <p className="max-w-[38ch] text-[15px] leading-6 text-muted-foreground">
          {t("signUp.description")}
        </p>
      </header>

      {error ? (
        <Alert variant="destructive" className="mt-6">
          <AlertTitle>{t("signUp.errorTitle")}</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      <div className="mt-7">
        <AuthOAuthButtons
          googleLabel={t("signUp.oauthGoogle")}
          githubLabel={t("signUp.oauthGitHub")}
          onSelect={methods.onOAuth}
          disabled={methods.pending}
        />
      </div>

      <div className="my-6">
        <AuthDivider label={t("signUp.or")} />
      </div>

      <form.AppForm>
        <Form form={form} className="flex flex-col gap-4">
          <FieldGroup className="gap-5">
            <form.AppField name="name">
              {(field) => (
                <field.TextField
                  label={t("signUp.nameLabel")}
                  placeholder={t("signUp.namePlaceholder")}
                  autoComplete="name"
                  required
                  maxLength={50}
                />
              )}
            </form.AppField>
            <form.AppField name="email">
              {(field) => (
                <field.TextField
                  type="email"
                  label={t("signUp.emailLabel")}
                  placeholder={t("signUp.emailPlaceholder")}
                  autoComplete="email"
                  required
                />
              )}
            </form.AppField>
            <form.AppField name="password">
              {(field) => (
                <field.PasswordField
                  label={t("signUp.passwordLabel")}
                  description={t("signUp.passwordDescription")}
                  autoComplete="new-password"
                  required
                  minLength={8}
                  maxLength={64}
                />
              )}
            </form.AppField>
          </FieldGroup>

          <form.SubmitButton
            disabled={methods.pending}
            className="mt-2 h-11 w-full text-[15px]"
            pendingLabel={t("signUp.submitting")}
          >
            {t("signUp.submit")}
          </form.SubmitButton>

          <p className="text-xs leading-5 text-muted-foreground">{t("signUp.termsPrefix")}</p>
        </Form>
      </form.AppForm>

      <footer className="mt-8 border-t border-border/70 pt-6 text-sm text-muted-foreground">
        {t("signUp.signInPrompt")}{" "}
        <Link
          href="/auth/sign-in"
          className="rounded-sm font-medium text-foreground underline decoration-border underline-offset-4 transition-colors hover:decoration-current focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          {t("signUp.signInLink")}
        </Link>
      </footer>
    </div>
  );
}
