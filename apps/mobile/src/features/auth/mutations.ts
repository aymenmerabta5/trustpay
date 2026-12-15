import * as Linking from "expo-linking";
import { consumeExpoCallbackCookie, identityClient } from "@/lib/auth-client";
import type { IdentityOAuthProvider } from "@/lib/auth-model";

export function signInWithOAuth(provider: IdentityOAuthProvider) {
  return identityClient.signInWithOAuth({ provider, callbackURL: "/dashboard" });
}

export function signInWithEmail(input: { email: string; password: string }) {
  // Unverified sign-ins trigger a verification email from the server using
  // this callback, so it targets the route that completes the cookie handoff.
  return identityClient.signInWithEmail({ ...input, callbackURL: "/auth/verify-email" });
}
export function signUpWithEmail(input: { name: string; email: string; password: string }) {
  // The server's sign-up verification email reuses this callback, so point it
  // at the route that completes the Expo cookie handoff.
  return identityClient.signUpWithEmail({ ...input, callbackURL: "/auth/verify-email" });
}
export function verifyAuthChallenge(
  method: "authenticator" | "backup",
  input: { code: string; trustDevice: boolean },
) {
  return method === "backup"
    ? identityClient.verifyBackupCode(input)
    : identityClient.verifyTwoFactor(input);
}
export function requestPasswordReset(email: string) {
  // `redirectTo` is not rewritten by the Expo client: it must already be an
  // app deep link so the reset token reaches this app instead of a browser.
  return identityClient.requestPasswordReset({
    email,
    redirectTo: Linking.createURL("/auth/reset-password"),
  });
}
export function resetPassword(input: { newPassword: string; token: string }) {
  return identityClient.resetPassword(input);
}

/** Merge the Expo callback cookie into the auth jar and refetch the session. */
export function completeEmailCallbackCookie(setCookie: string): Promise<boolean> {
  return consumeExpoCallbackCookie(setCookie);
}

export function requestMagicLink(email: string) {
  return identityClient.requestMagicLink({ email, callbackURL: "/auth/magic-link" });
}
export function requestEmailVerification(email: string) {
  return identityClient.requestEmailVerification({ email, callbackURL: "/auth/verify-email" });
}

export function enableTwoFactor(password: string) {
  return identityClient.enableTwoFactor({ password });
}
export function verifyTwoFactorSetup(code: string) {
  return identityClient.verifyTwoFactor({ code, trustDevice: false });
}
