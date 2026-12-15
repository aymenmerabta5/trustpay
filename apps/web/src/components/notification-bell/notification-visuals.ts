import {
  Banknote,
  Bell,
  CircleCheck,
  MessageSquare,
  ReceiptText,
  SendHorizontal,
  ShieldCheck,
  TriangleExclamationPoint,
  UserPlus,
  type LucideIcon,
} from "lucide-react";

const NOTIFICATION_ICON_RULES: ReadonlyArray<readonly [RegExp, LucideIcon]> = [
  [/(payment|invoice|billing|charge|refund|payout)/, ReceiptText],
  [/(request)/, SendHorizontal],
  [/(security|auth|login|session|password|passkey)/, ShieldCheck],
  [/(message|chat|comment)/, MessageSquare],
  [/(invite|member|team|organization|workspace)/, UserPlus],
  [/(fail|error|declin|overdue|expired)/, TriangleExclamationPoint],
  [/(paid|success|complete|settled|confirm)/, CircleCheck],
  [/(transfer|wallet|balance|deposit|withdraw)/, Banknote],
];

const NOTIFICATION_TONE_RULES: ReadonlyArray<readonly [RegExp, string]> = [
  [/(fail|error|declin|overdue|expired|cancel)/, "bg-destructive/10 text-destructive"],
  [/(paid|success|complete|settled|confirm)/, "bg-success/10 text-success"],
  [/(pending|reminder|due)/, "bg-warning/10 text-warning"],
];

const DEFAULT_NOTIFICATION_TONE = "bg-primary/10 text-primary";

export function resolveNotificationIcon(type: string): LucideIcon {
  const key = type.toLowerCase();
  for (const [pattern, icon] of NOTIFICATION_ICON_RULES) {
    if (pattern.test(key)) return icon;
  }
  return Bell;
}

export function resolveNotificationTone(type: string): string {
  const key = type.toLowerCase();
  for (const [pattern, tone] of NOTIFICATION_TONE_RULES) {
    if (pattern.test(key)) return tone;
  }
  return DEFAULT_NOTIFICATION_TONE;
}
