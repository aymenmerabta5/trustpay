import { oc } from "@orpc/contract";
import { safetyContract } from "../safety/contract";
import {
  getMyProfileInputSchema,
  getMyProfileOutputSchema,
  updateMyProfileInputSchema,
  updateMyProfileOutputSchema,
  getProfileByUsernameInputSchema,
  getProfileByUsernameOutputSchema,
  checkUsernameInputSchema,
  checkUsernameOutputSchema,
  setUsernameInputSchema,
  setUsernameOutputSchema,
  getKycStatusInputSchema,
  getKycStatusOutputSchema,
  submitKycDocumentInputSchema,
  submitKycDocumentOutputSchema,
  listKycDocumentsInputSchema,
  listKycDocumentsOutputSchema,
  listContactsInputSchema,
  listContactsOutputSchema,
  createContactInputSchema,
  createContactOutputSchema,
  updateContactInputSchema,
  updateContactOutputSchema,
  removeContactInputSchema,
  removeContactOutputSchema,
  // Additive (A02, announced in handoff): admin KYC review, contact
  // block/unblock + recents, and the security-center pass-through.
  blockContactInputSchema,
  blockContactOutputSchema,
  unblockContactInputSchema,
  unblockContactOutputSchema,
  listRecentContactsInputSchema,
  listRecentContactsOutputSchema,
  listPendingKycDocumentsInputSchema,
  listPendingKycDocumentsOutputSchema,
  approveKycDocumentInputSchema,
  approveKycDocumentOutputSchema,
  rejectKycDocumentInputSchema,
  rejectKycDocumentOutputSchema,
  getSecurityCenterInputSchema,
  getSecurityCenterOutputSchema,
} from "./schemas";

const profilesContractErrors = {
  UNAUTHORIZED: { message: "Authentication is required" },
  FORBIDDEN: { message: "The operation is not permitted" },
  NOT_FOUND: { message: "The resource was not found" },
  BAD_REQUEST: { message: "The request is invalid" },
  CONFLICT: { message: "The request conflicts with current state" },
  NOT_IMPLEMENTED: { message: "Reserved for Wave 1 implementation" },
  INTERNAL_SERVER_ERROR: { message: "The operation could not be committed" },
} as const;

export const profilesContract = {
  getMyProfile: oc
    .route({ method: "GET", path: "/payments/profiles/me" })
    .errors(profilesContractErrors)
    .input(getMyProfileInputSchema)
    .output(getMyProfileOutputSchema),
  updateMyProfile: oc
    .route({ method: "POST", path: "/payments/profiles/me" })
    .errors(profilesContractErrors)
    .input(updateMyProfileInputSchema)
    .output(updateMyProfileOutputSchema),
  getProfileByUsername: oc
    .route({ method: "GET", path: "/payments/profiles/username/{username}" })
    .errors(profilesContractErrors)
    .input(getProfileByUsernameInputSchema)
    .output(getProfileByUsernameOutputSchema),
  checkUsername: oc
    .route({ method: "GET", path: "/payments/profiles/username/check" })
    .errors(profilesContractErrors)
    .input(checkUsernameInputSchema)
    .output(checkUsernameOutputSchema),
  setUsername: oc
    .route({ method: "POST", path: "/payments/profiles/username" })
    .errors(profilesContractErrors)
    .input(setUsernameInputSchema)
    .output(setUsernameOutputSchema),
  getKycStatus: oc
    .route({ method: "GET", path: "/payments/profiles/kyc" })
    .errors(profilesContractErrors)
    .input(getKycStatusInputSchema)
    .output(getKycStatusOutputSchema),
  submitKycDocument: oc
    .route({ method: "POST", path: "/payments/profiles/kyc/documents" })
    .errors(profilesContractErrors)
    .input(submitKycDocumentInputSchema)
    .output(submitKycDocumentOutputSchema),
  listKycDocuments: oc
    .route({ method: "GET", path: "/payments/profiles/kyc/documents" })
    .errors(profilesContractErrors)
    .input(listKycDocumentsInputSchema)
    .output(listKycDocumentsOutputSchema),
  // Additive (A02): security-center data pass-through (2FA + active sessions).
  getSecurityCenter: oc
    .route({ method: "GET", path: "/payments/profiles/security" })
    .errors(profilesContractErrors)
    .input(getSecurityCenterInputSchema)
    .output(getSecurityCenterOutputSchema),
  // Additive (A02): admin KYC review queue. A12 surfaces these in the admin
  // users page; the procedures themselves are admin-only (requireAdmin).
  admin: {
    listPendingKycDocuments: oc
      .route({ method: "GET", path: "/payments/profiles/admin/kyc/documents" })
      .errors(profilesContractErrors)
      .input(listPendingKycDocumentsInputSchema)
      .output(listPendingKycDocumentsOutputSchema),
    approveKycDocument: oc
      .route({
        method: "POST",
        path: "/payments/profiles/admin/kyc/documents/{documentId}/approve",
      })
      .errors(profilesContractErrors)
      .input(approveKycDocumentInputSchema)
      .output(approveKycDocumentOutputSchema),
    rejectKycDocument: oc
      .route({ method: "POST", path: "/payments/profiles/admin/kyc/documents/{documentId}/reject" })
      .errors(profilesContractErrors)
      .input(rejectKycDocumentInputSchema)
      .output(rejectKycDocumentOutputSchema),
  },
  // Customer protections and privacy-controlled case access (see
  // packages/api/src/safety). Mounted here because this namespace is wired.
  safety: safetyContract,
};

export const contactsContract = {
  listContacts: oc
    .route({ method: "GET", path: "/payments/contacts" })
    .errors(profilesContractErrors)
    .input(listContactsInputSchema)
    .output(listContactsOutputSchema),
  createContact: oc
    .route({ method: "POST", path: "/payments/contacts" })
    .errors(profilesContractErrors)
    .input(createContactInputSchema)
    .output(createContactOutputSchema),
  updateContact: oc
    .route({ method: "POST", path: "/payments/contacts/{contactId}" })
    .errors(profilesContractErrors)
    .input(updateContactInputSchema)
    .output(updateContactOutputSchema),
  removeContact: oc
    .route({ method: "POST", path: "/payments/contacts/{contactId}/remove" })
    .errors(profilesContractErrors)
    .input(removeContactInputSchema)
    .output(removeContactOutputSchema),
  // Additive (A02): block/unblock a user and recent-recipient ordering.
  blockContact: oc
    .route({ method: "POST", path: "/payments/contacts/block" })
    .errors(profilesContractErrors)
    .input(blockContactInputSchema)
    .output(blockContactOutputSchema),
  unblockContact: oc
    .route({ method: "POST", path: "/payments/contacts/unblock" })
    .errors(profilesContractErrors)
    .input(unblockContactInputSchema)
    .output(unblockContactOutputSchema),
  listRecentContacts: oc
    .route({ method: "GET", path: "/payments/contacts/recents" })
    .errors(profilesContractErrors)
    .input(listRecentContactsInputSchema)
    .output(listRecentContactsOutputSchema),
};
