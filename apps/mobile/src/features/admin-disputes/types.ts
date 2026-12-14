import type { ApiClient } from "@/lib/orpc";

/** Admin-dispute DTOs derived from the frozen payments.disputes procedures (type-only). */
export type DisputeItem = Awaited<
  ReturnType<ApiClient["payments"]["disputes"]["listDisputes"]>
>["items"][number];
export type DisputeEvent = Awaited<
  ReturnType<ApiClient["payments"]["disputes"]["listDisputeEvents"]>
>["items"][number];

export type DisputeResolution = "resolved_buyer" | "resolved_seller" | "split";

export const DISPUTE_RESOLUTIONS: readonly DisputeResolution[] = [
  "resolved_buyer",
  "resolved_seller",
  "split",
];
