import { implement } from "@orpc/server";
import { createProfilesActions, createContactsActions } from "./actions";
import { profilesContract, contactsContract } from "./contract";
import type { ProfilesTransportContext } from "./context";

export function createProfilesProcedures<TContext extends ProfilesTransportContext>() {
  const implementer = implement<typeof profilesContract, TContext>(profilesContract);
  const actions = createProfilesActions();
  return {
    getMyProfile: implementer.getMyProfile.handler(actions.getMyProfile),
    updateMyProfile: implementer.updateMyProfile.handler(actions.updateMyProfile),
    getProfileByUsername: implementer.getProfileByUsername.handler(actions.getProfileByUsername),
    checkUsername: implementer.checkUsername.handler(actions.checkUsername),
    setUsername: implementer.setUsername.handler(actions.setUsername),
    getKycStatus: implementer.getKycStatus.handler(actions.getKycStatus),
    submitKycDocument: implementer.submitKycDocument.handler(actions.submitKycDocument),
    listKycDocuments: implementer.listKycDocuments.handler(actions.listKycDocuments),
  };
}

export type ProfilesProcedures<TContext extends ProfilesTransportContext> = ReturnType<
  typeof createProfilesProcedures<TContext>
>;

export function createContactsProcedures<TContext extends ProfilesTransportContext>() {
  const implementer = implement<typeof contactsContract, TContext>(contactsContract);
  const actions = createContactsActions();
  return {
    listContacts: implementer.listContacts.handler(actions.listContacts),
    createContact: implementer.createContact.handler(actions.createContact),
    updateContact: implementer.updateContact.handler(actions.updateContact),
    removeContact: implementer.removeContact.handler(actions.removeContact),
  };
}

export type ContactsProcedures<TContext extends ProfilesTransportContext> = ReturnType<
  typeof createContactsProcedures<TContext>
>;
