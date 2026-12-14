const ERROR_KEYS: Record<string, string> = {
  TRANSFER_SELF_REQUEST: "selfTransfer",
  TRANSFER_SELF_TRANSFER: "selfTransfer",
  TRANSFER_RECIPIENT_NOT_FOUND: "recipientNotFound",
  TRANSFER_RECIPIENT_BLOCKED: "recipientBlocked",
  TRANSFER_INSUFFICIENT_FUNDS: "insufficientFunds",
  TRANSFER_RISK_BLOCKED: "riskBlocked",
  TRANSFER_CHALLENGE_REQUIRED: "challengeRequired",
  TRANSFER_PAYMENT_HELD: "paymentHeld",
  TRANSFER_REQUEST_ALREADY_PAID: "alreadyPaid",
  TRANSFER_REQUEST_EXPIRED: "requestExpired",
  TRANSFER_INVALID_AMOUNT: "invalidAmount",
};

export function requestErrorKey(errorCode: string | null): string | undefined {
  return errorCode ? ERROR_KEYS[errorCode] : undefined;
}
