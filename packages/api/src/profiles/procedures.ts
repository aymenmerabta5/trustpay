import { implement } from "@orpc/server";
import { createSafetyProcedures } from "../safety/procedures";
import { createProfilesActions, createContactsActions } from "./actions";
import { profilesContract, contactsContract } from "./contract";
import type { ProfilesTransportContext } from "./context";

export function createProfilesProcedures<TContext extends ProfilesTransportContext>() {
  const implementer = implement<typeof profilesContract, TContext>(profilesContract);
  const actions = createProfilesActions<TContext>();
  return {
    getMyProfile: implementer.getMyProfile.handler(actions.getMyProfile),
    updateMyProfile: implementer.updateMyProfile.handler(actions.updateMyProfile),
    getProfileByUsername: implementer.getProfileByUsername.handler(actions.getProfileByUsername),
    checkUsername: implementer.checkUsername.handler(actions.checkUsername),
    setUsername: implementer.setUsername.handler(actions.setUsername),
    getKycStatus: implementer.getKycStatus.handler(actions.getKycStatus),
    submitKycDocument: implementer.submitKycDocument.handler(actions.submitKycDocument),
    listKycDocuments: implementer.listKycDocuments.handler(actions.listKycDocuments),
    getSecurityCenter: implementer.getSecurityCenter.handler(actions.getSecurityCenter),
    admin: {
      listPendingKycDocuments: implementer.admin.listPendingKycDocuments.handler(
        actions.admin.listPendingKycDocuments,
      ),
      approveKycDocument: implementer.admin.approveKycDocument.handler(
        actions.admin.approveKycDocument,
      ),
      rejectKycDocument: implementer.admin.rejectKycDocument.handler(
        actions.admin.rejectKycDocument,
      ),
    },
    safety: createSafetyProcedures<TContext>(),
  };
}

export type ProfilesProcedures<TContext extends ProfilesTransportContext> = ReturnType<
  typeof createProfilesProcedures<TContext>
>;

export function createContactsProcedures<TContext extends ProfilesTransportContext>() {
  const implementer = implement<typeof contactsContract, TContext>(contactsContract);
  const actions = createContactsActions<TContext>();
  return {
    listContacts: implementer.listContacts.handler(actions.listContacts),
    createContact: implementer.createContact.handler(actions.createContact),
    updateContact: implementer.updateContact.handler(actions.updateContact),
    removeContact: implementer.removeContact.handler(actions.removeContact),
    blockContact: implementer.blockContact.handler(actions.blockContact),
    unblockContact: implementer.unblockContact.handler(actions.unblockContact),
    listRecentContacts: implementer.listRecentContacts.handler(actions.listRecentContacts),
  };
}

export type ContactsProcedures<TContext extends ProfilesTransportContext> = ReturnType<
  typeof createContactsProcedures<TContext>
>;
