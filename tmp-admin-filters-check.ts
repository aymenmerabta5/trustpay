import { listAdminUsersWithRisk } from "./packages/services/src/application/composition/admin-users-directory";

const summary = (label: string, result: Awaited<ReturnType<typeof listAdminUsersWithRisk>>) => {
  console.log(
    label,
    "total=" + result.total,
    result.users.map((user) => [user.email, user.role, user.banned, user.riskLevel]),
  );
};

summary("all", await listAdminUsersWithRisk({ page: 1, limit: 3 }));
summary("admins", await listAdminUsersWithRisk({ role: "admin", page: 1, limit: 20 }));
summary("suspended", await listAdminUsersWithRisk({ status: "suspended", page: 1, limit: 3 }));
summary(
  "high-risk",
  await listAdminUsersWithRisk({ riskLevel: "high_suspicion", page: 1, limit: 3 }),
);
summary("search", await listAdminUsersWithRisk({ search: "ranim", page: 1, limit: 3 }));
summary(
  "combined",
  await listAdminUsersWithRisk({
    role: "user",
    status: "active",
    riskLevel: "normal",
    page: 1,
    limit: 3,
  }),
);
process.exit(0);
