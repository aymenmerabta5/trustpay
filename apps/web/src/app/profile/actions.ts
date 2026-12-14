"use server";

import { headers } from "next/headers";
import { createContext, uploadOwnedStorageObjectForRequest } from "@repo/api";

export interface ProfileStorageUpload {
  id: string;
  mimeType: string;
  byteSize: number;
  originalName: string;
  createdAt: string;
}

/** Uploads an owned avatar or KYC file through server-side product logic. */
export async function uploadProfileStorageObject(input: {
  base64: string;
  mimeType: string;
  originalName: string;
}): Promise<ProfileStorageUpload> {
  const context = await createContext(await headers());
  if (!context.user?.id) throw new Error("Authentication is required");
  return await uploadOwnedStorageObjectForRequest(context, input);
}
