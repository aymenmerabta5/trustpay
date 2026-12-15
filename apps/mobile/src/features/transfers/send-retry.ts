/**
 * Idempotency-key lifecycle for send attempts.
 *
 * Errors that leave the transfer resumable keep the key: a step-up challenge
 * or a risk hold both mean the transfer is pending, so resuming must reuse
 * the key. Every other machine-coded rejection failed the attempt, so the key
 * is rotated to let the user retry after correcting the form. Ambiguous
 * (code-less) failures keep the key so a retry can never double-send.
 */
const RESUMABLE_SEND_ERRORS = new Set(["TRANSFER_CHALLENGE_REQUIRED", "TRANSFER_PAYMENT_HELD"]);

export function shouldRotateSendKey(machineCode: string | null): boolean {
  return machineCode !== null && !RESUMABLE_SEND_ERRORS.has(machineCode);
}
