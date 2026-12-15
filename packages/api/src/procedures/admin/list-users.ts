import { oc } from "@orpc/contract";
import { z } from "zod";
import { implement } from "@orpc/server";
import { createServiceORPCError } from "../../utils/service-error";
import type { ApiContext } from "../../context";

export const suspicionAssessmentSchema = z.object({
  score: z.number().int().min(0).max(100),
  level: z.enum(["normal", "low_suspicion", "high_suspicion"]),
  factors: z.array(
    z.object({
      code: z.enum([
        "spend_income_ratio",
        "spend_without_income",
        "account_suspended",
        "email_unverified",
        "new_account",
      ]),
      points: z.number().int().min(0).max(100),
    }),
  ),
});

export const adminUserSchema = z.object({
  id: z.string(),
  name: z.string().nullable(),
  email: z.string().email(),
  role: z.enum(["user", "admin"]),
  banned: z.boolean(),
  incomeMinor: z.number().int().nonnegative(),
  monthlySpendMinor: z.number().int().nonnegative(),
  riskLevel: z.enum(["normal", "low_suspicion", "high_suspicion"]),
  suspicion: suspicionAssessmentSchema,
});

const contract = {
  list: oc
    .route({ method: "GET", path: "/admin/users" })
    .errors({
      UNAUTHORIZED: { message: "Authentication required" },
      FORBIDDEN: { message: "Administrator access required" },
      TOO_MANY_REQUESTS: { message: "Too many requests" },
      SERVICE_UNAVAILABLE: { message: "Rate limiting unavailable" },
      INTERNAL_SERVER_ERROR: { message: "Unable to list users" },
    })
    .input(
      z.object({
        search: z.string().trim().max(120).optional(),
        role: z.enum(["user", "admin"]).optional(),
        status: z.enum(["active", "suspended"]).optional(),
        riskLevel: z.enum(["normal", "low_suspicion", "high_suspicion"]).optional(),
        page: z.number().int().min(1).default(1),
        limit: z.number().int().min(1).max(100).default(20),
      }),
    )
    .output(z.object({ users: z.array(adminUserSchema), total: z.number().int().nonnegative() })),
};

export const adminListUsersContract = contract.list;
const implementer = implement<typeof contract, ApiContext>(contract);

export const adminListUsers = implementer.list.handler(async ({ context, input }) => {
  try {
    return await context.application.admin.listUsers(input);
  } catch (error) {
    return createServiceORPCError(error, {
      codeMap: {
        APPLICATION_UNAUTHENTICATED: "UNAUTHORIZED",
        APPLICATION_ACCOUNT_SUSPENDED: "FORBIDDEN",
        APPLICATION_ADMIN_REQUIRED: "FORBIDDEN",
        APPLICATION_RATE_LIMITED: "TOO_MANY_REQUESTS",
        APPLICATION_RATE_LIMIT_UNAVAILABLE: "SERVICE_UNAVAILABLE",
        ADMIN_FORBIDDEN: "FORBIDDEN",
        ADMIN_ACTOR_BANNED: "FORBIDDEN",
      },
      fallbackMessage: "Unable to list users",
    });
  }
});
