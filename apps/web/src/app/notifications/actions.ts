"use server";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createRequestApplicationForRequest } from "@repo/services/application";

async function application() {
  return createRequestApplicationForRequest(new Headers(await headers()));
}
export async function createSelfNotificationAction(input: unknown) {
  const parsed = z
    .object({ title: z.string().trim().min(1).max(160), body: z.string().max(2000) })
    .safeParse(input);
  if (!parsed.success) throw new Error("Invalid notification input");
  const result = await (
    await application()
  ).notifications.createSelf({
    kind: "user.note",
    title: parsed.data.title,
    body: parsed.data.body,
    href: "/notifications",
    data: {},
  });
  revalidatePath("/notifications");
  return result;
}
export async function markNotificationReadAction(input: unknown) {
  const parsed = z.object({ notificationId: z.string().min(1).max(128) }).safeParse(input);
  if (!parsed.success) throw new Error("Invalid notification id");
  const result = await (await application()).notifications.markRead(parsed.data);
  revalidatePath("/notifications");
  return result;
}
export async function registerNotificationDeviceAction(input: unknown) {
  const parsed = z
    .object({ platform: z.enum(["web", "ios", "android"]), pushToken: z.string().min(1).max(4096) })
    .safeParse(input);
  if (!parsed.success) throw new Error("Invalid notification device");
  return (await application()).notifications.registerDevice(parsed.data);
}
