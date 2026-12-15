/**
 * Idempotency-key lifecycle for money-moving attempts (send, pay request).
 *
 * Errors that leave the attempt resumable keep the key: a step-up challenge
 * or a risk hold both mean the operation is pending, so resuming must reuse
 * the key. Every other machine-coded rejection failed the attempt, so the key
 * is rotated to let the user retry after correcting the cause. Ambiguous
 * (code-less) failures keep the key so a retry can never double-pay.
 */
const RESUMABLE_ATTEMPT_ERRORS = new Set(["TRANSFER_CHALLENGE_REQUIRED", "TRANSFER_PAYMENT_HELD"]);

export function shouldRotateAttemptKey(machineCode: string | null): boolean {
  return machineCode !== null && !RESUMABLE_ATTEMPT_ERRORS.has(machineCode);
}
