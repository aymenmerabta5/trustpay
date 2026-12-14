"use client";
import { orpcClient } from "@/lib/orpc";
import type { KycDocumentType } from "./model";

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
