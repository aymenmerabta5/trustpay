import "server-only";
import * as React from "react";
import { render } from "react-email";
import { Resend } from "resend";
import * as nodemailer from "nodemailer";
import { env } from "@repo/config/server";

export interface SendEmailOptions {
  from?: string;
  replyTo?: string;
  cc?: string | string[];
  bcc?: string | string[];
}

let smtpTransport: nodemailer.Transporter | undefined;

function isLocalAuthOrigin(): boolean {
  try {
    const { hostname } = new URL(env.BETTER_AUTH_URL);
    return (
      hostname === "localhost" ||
      hostname === "127.0.0.1" ||
      hostname === "::1" ||
      hostname === "[::1]"
    );
  } catch {
    return false;
  }
}

function hasConfiguredTransport(): boolean {
  if (env.EMAIL_PROVIDER === "resend") {
    return Boolean(env.RESEND_API_KEY && !env.RESEND_API_KEY.includes("REPLACE_WITH"));
  }
  return Boolean(env.SMTP_HOST);
}

function logLocalEmail(to: string | string[], subject: string, html: string): void {
  const links = [
    ...new Set(
      Array.from(html.matchAll(/href="([^"]+)"/g), (match) => match[1].replaceAll("&amp;", "&")),
    ),
  ];
  console.warn(
    [
      "[email] No email transport is configured; nothing was sent.",
      `  To: ${Array.isArray(to) ? to.join(", ") : to}`,
      `  Subject: ${subject}`,
      ...(links.length > 0
        ? ["  Links:", ...links.map((link) => `    ${link}`)]
        : ["  (no links found in the message)"]),
    ].join("\n"),
  );
}

function getSmtpTransport(): nodemailer.Transporter {
  if (smtpTransport) return smtpTransport;
  if (!env.SMTP_HOST) throw new Error("SMTP_HOST is not configured");
  if (env.SMTP_USER && !env.SMTP_PASSWORD) {
    throw new Error("SMTP_PASSWORD is not configured");
  }
  smtpTransport = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_SECURE === "true",
    auth:
      env.SMTP_USER && env.SMTP_PASSWORD
        ? { user: env.SMTP_USER, pass: env.SMTP_PASSWORD }
        : undefined,
  });
  return smtpTransport;
}

async function sendWithSmtp(
  to: string | string[],
  subject: string,
  html: string,
  options?: SendEmailOptions,
): Promise<{ id: string }> {
  const info = await getSmtpTransport().sendMail({
    from: options?.from ?? env.EMAIL_FROM,
    to,
    subject,
    html,
    replyTo: options?.replyTo,
    cc: options?.cc,
    bcc: options?.bcc,
  });
  return { id: info.messageId };
}

async function sendWithResend(
  to: string | string[],
  subject: string,
  html: string,
  options?: SendEmailOptions,
): Promise<{ id: string }> {
  if (!env.RESEND_API_KEY || env.RESEND_API_KEY.includes("REPLACE_WITH")) {
    throw new Error("RESEND_API_KEY is not configured");
  }
  const { data, error } = await new Resend(env.RESEND_API_KEY).emails.send({
    from: options?.from ?? env.EMAIL_FROM,
    to: Array.isArray(to) ? to : [to],
    subject,
    html,
    replyTo: options?.replyTo,
    cc: options?.cc,
    bcc: options?.bcc,
  });
  if (error) throw new Error(error.message ?? "Email delivery failed");
  if (!data?.id) throw new Error("Email provider returned no delivery ID");
  return { id: data.id };
}

export async function sendEmail<T extends object>(
  to: string | string[],
  subject: string,
  EmailComponent: React.ComponentType<T>,
  componentProps: T & React.Attributes,
  options?: SendEmailOptions,
): Promise<{ id: string }> {
  const html = await render(React.createElement(EmailComponent, componentProps));
  if (!hasConfiguredTransport()) {
    if (!isLocalAuthOrigin()) {
      throw new Error(
        "Email delivery is not configured: set SMTP_HOST (with credentials) or EMAIL_PROVIDER=resend with a real RESEND_API_KEY",
      );
    }
    logLocalEmail(to, subject, html);
    return { id: `local-console-${Date.now()}` };
  }
  if (env.EMAIL_PROVIDER === "resend") {
    return sendWithResend(to, subject, html, options);
  }
  return sendWithSmtp(to, subject, html, options);
}
