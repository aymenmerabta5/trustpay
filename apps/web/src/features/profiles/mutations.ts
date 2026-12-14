"use client";
import { uploadProfileStorageObject } from "@/app/profile/actions";
import { orpcClient } from "@/lib/orpc";

export type KycDocumentType =
  | "passport"
  | "id_card"
  | "drivers_license"
  | "selfie"
  | "proof_of_address";

/** Uploads an avatar or KYC file through the profile server action. */
export function uploadStorageObject(input: {
  base64: string;
  mimeType: string;
  originalName: string;
}) {
  return uploadProfileStorageObject(input);
}

export function setUsername(username: string) {
  return orpcClient.payments.profiles.setUsername({ username });
}

export function updateMyProfile(input: {
  displayName?: string;
  phone?: string;
  locale?: "en" | "fr" | "ar";
  avatarStorageObjectId?: string | null;
}) {
  return orpcClient.payments.profiles.updateMyProfile(input);
}

export function submitKycDocument(input: {
  documentType: KycDocumentType;
  fileName: string;
  mimeType: string;
  storageObjectId?: string;
}) {
  return orpcClient.payments.profiles.submitKycDocument(input);
}

export function createContact(input: { identifier: string; label?: string; isTrusted?: boolean }) {
  return orpcClient.payments.contacts.createContact(input);
}

export function updateContact(input: { contactId: string; label?: string; isTrusted?: boolean }) {
  return orpcClient.payments.contacts.updateContact(input);
}

export function removeContact(contactId: string) {
  return orpcClient.payments.contacts.removeContact({ contactId });
}

export function blockContact(contactUserId: string) {
  return orpcClient.payments.contacts.blockContact({ contactUserId });
}

export function unblockContact(contactUserId: string) {
  return orpcClient.payments.contacts.unblockContact({ contactUserId });
}

/** Reads a browser File as canonical base64 for the upload server action. */
export async function fileToBase64(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}
