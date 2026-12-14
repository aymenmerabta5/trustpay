import { ORPCError } from "@orpc/server";

function notImplemented(): never {
  throw new ORPCError("NOT_IMPLEMENTED", {
    message: "Wave 1: implemented by the owning agent (see docs/trustpay/ARCHITECTURE.md)",
  });
}

export function createProfilesActions() {
  return {
    getMyProfile: async () => notImplemented(),
    updateMyProfile: async () => notImplemented(),
    getProfileByUsername: async () => notImplemented(),
    checkUsername: async () => notImplemented(),
    setUsername: async () => notImplemented(),
    getKycStatus: async () => notImplemented(),
    submitKycDocument: async () => notImplemented(),
    listKycDocuments: async () => notImplemented(),
  };
}

export function createContactsActions() {
  return {
    listContacts: async () => notImplemented(),
    createContact: async () => notImplemented(),
    updateContact: async () => notImplemented(),
    removeContact: async () => notImplemented(),
  };
}
