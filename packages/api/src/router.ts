import { implement, os } from "@orpc/server";
import { appContract } from "./contract";
import { health } from "./procedures/health";
import type { ApiContext } from "./context";
import { me } from "./procedures/me";
import { adminListUsers } from "./procedures/admin/list-users";
import { adminCreateUser } from "./procedures/admin/create-user";
import { adminChangeRole } from "./procedures/admin/change-role";
import { adminSetBanned } from "./procedures/admin/set-banned";
import { createIdentityProcedures } from "./identity/procedures";
import { createNotificationProcedures } from "./notifications/procedures";
import { createJobProcedures } from "./jobs/procedures";
import { createJobsServiceForRequest } from "./composition/jobs";
import { createStorageProcedures } from "./storage/procedures";
import { createOwnedStorageServiceForRequest } from "./composition/storage";

const implementer = implement<typeof appContract, ApiContext>(appContract);

export const appRouter = os
  .$context<ApiContext>()
  .prefix("/api")
  .router(
    implementer.router({
      health,
      me,
      adminUsers: {
        list: adminListUsers,
        create: adminCreateUser,
        changeRole: adminChangeRole,
        setBanned: adminSetBanned,
      },
      identity: createIdentityProcedures<ApiContext>(),
      notifications: createNotificationProcedures<ApiContext>(),
      jobs: createJobProcedures<ApiContext>((context) => createJobsServiceForRequest(context)),
      storage: createStorageProcedures<ApiContext>((context) =>
        createOwnedStorageServiceForRequest(context),
      ),
    }),
  );
