import "server-only";

/**
 * Step-up OTP delivery/verification port.
 *
 * Better Auth in this repo ships the `twoFactor` (TOTP) plugin but no
 * email-OTP plugin, so the default adapter stores a hashed one-time code in
 * the existing `verifications` table (the table Better Auth itself uses for
 * OTP-style identifiers: `risk-challenge:<intentId>`). A11 can swap this
 * adapter for email delivery later without touching the challenge service.
 */
export interface OtpPort {
  issue(input: {
    challengeId: string;
    userId: string;
    code: string;
    expiresAt: Date;
  }): Promise<void>;
  verify(input: { challengeId: string; userId: string; code: string }): Promise<boolean>;
  discard(challengeId: string): Promise<void>;
}

export type ChallengeResumeExecutor = (input: {
  challengeId: string;
  userId: string;
  payload: Record<string, unknown>;
}) => Promise<{ referenceId: string | null }>;
