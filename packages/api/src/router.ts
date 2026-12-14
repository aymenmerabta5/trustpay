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
import { createWalletProcedures } from "./wallet/procedures";
import { createProfilesProcedures } from "./profiles/procedures";
import { createContactsProcedures } from "./profiles/procedures";
import { createTransfersProcedures } from "./transfers/procedures";
import { createRequestsProcedures } from "./transfers/procedures";
import { createCheckoutProcedures } from "./checkout/procedures";
import { createLinksProcedures } from "./checkout/procedures";
import { createMerchantProcedures } from "./merchant/procedures";
import { createRefundsProcedures } from "./lifecycle/procedures";
import { createRecurringProcedures } from "./lifecycle/procedures";
import { createRiskProcedures } from "./risk/procedures";
import { createDisputesProcedures } from "./disputes/procedures";
import { createDeveloperProcedures } from "./developer/procedures";
import { createStatementsProcedures } from "./developer/procedures";
import { createPaymentsAdminProcedures } from "./admin/procedures";
import { createLabProcedures } from "./lab/procedures";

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
      payments: {
        wallet: createWalletProcedures<ApiContext>(),
        profiles: createProfilesProcedures<ApiContext>(),
        contacts: createContactsProcedures<ApiContext>(),
        transfers: createTransfersProcedures<ApiContext>(),
        requests: createRequestsProcedures<ApiContext>(),
        checkout: createCheckoutProcedures<ApiContext>(),
        links: createLinksProcedures<ApiContext>(),
        merchant: createMerchantProcedures<ApiContext>(),
        refunds: createRefundsProcedures<ApiContext>(),
        recurring: createRecurringProcedures<ApiContext>(),
        risk: createRiskProcedures<ApiContext>(),
        disputes: createDisputesProcedures<ApiContext>(),
        dev: createDeveloperProcedures<ApiContext>(),
        statements: createStatementsProcedures<ApiContext>(),
        admin: createPaymentsAdminProcedures<ApiContext>(),
      },
      lab: createLabProcedures<ApiContext>(),
    }),
  );
