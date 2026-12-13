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
};
