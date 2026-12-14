import { healthContract } from "./procedures/health";
import { meContract } from "./procedures/me";
import { adminListUsersContract } from "./procedures/admin/list-users";
import { adminCreateUserContract } from "./procedures/admin/create-user";
import { adminChangeRoleContract } from "./procedures/admin/change-role";
import { adminSetBannedContract } from "./procedures/admin/set-banned";
import { identityContract } from "./identity/contract";
import { notificationsContract } from "./notifications/contract";
import { jobsContract } from "./jobs/contract";
import { storageContract } from "./storage/contract";
import { walletContract } from "./wallet/contract";
import { profilesContract } from "./profiles/contract";
import { contactsContract } from "./profiles/contract";
import { transfersContract } from "./transfers/contract";
import { requestsContract } from "./transfers/contract";
import { checkoutContract } from "./checkout/contract";
import { linksContract } from "./checkout/contract";
import { merchantContract } from "./merchant/contract";
import { refundsContract } from "./lifecycle/contract";
import { recurringContract } from "./lifecycle/contract";
import { riskContract } from "./risk/contract";
import { disputesContract } from "./disputes/contract";
import { developerContract } from "./developer/contract";
import { statementsContract } from "./developer/contract";
import { paymentsAdminContract } from "./admin/contract";
import { labContract } from "./lab/contract";

export const appContract = {
  health: healthContract,
  me: meContract,
  adminUsers: {
    list: adminListUsersContract,
    create: adminCreateUserContract,
    changeRole: adminChangeRoleContract,
    setBanned: adminSetBannedContract,
  },
  identity: identityContract,
  notifications: notificationsContract,
  jobs: jobsContract,
  storage: storageContract,
  payments: {
    wallet: walletContract,
    profiles: profilesContract,
    contacts: contactsContract,
    transfers: transfersContract,
    requests: requestsContract,
    checkout: checkoutContract,
    links: linksContract,
    merchant: merchantContract,
    refunds: refundsContract,
    recurring: recurringContract,
    risk: riskContract,
    disputes: disputesContract,
    dev: developerContract,
    statements: statementsContract,
    admin: paymentsAdminContract,
  },
  lab: labContract,
};
