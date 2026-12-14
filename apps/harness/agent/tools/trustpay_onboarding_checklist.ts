import { defineTool } from "eve/tools";
import { z } from "zod";

const CHECKLISTS = {
  user: {
    role: "Personal User",
    goal: "Learn how to inspect your wallet, send/request simulated money, pay links, and handle disputes.",
    steps: [
      {
        step: 1,
        title: "Check your simulated Wallet",
        route: "/wallet",
        learn: "See how balances are backed by ledger entries.",
      },
      {
        step: 2,
        title: "Send a simulated transfer",
        route: "/send",
        learn: "Experience P2P transfers and real-time risk evaluation.",
      },
      {
        step: 3,
        title: "Create a money request",
        route: "/request",
        learn: "Generate a shareable /request/[token] link to collect funds.",
      },
      {
        step: 4,
        title: "Inspect your transaction receipt",
        route: "/transactions",
        learn: "View full payment history, statuses, and ledger references.",
      },
      {
        step: 5,
        title: "Secure your account with 2FA & export a statement",
        route: "/2fa",
        learn:
          "Enable two-factor authentication and download PDF/CSV statements at /settings/statements.",
      },
    ],
  },
  merchant: {
    role: "Merchant",
    goal: "Set up a storefront, create products, share payment links, and track payouts.",
    steps: [
      {
        step: 1,
        title: "Configure your Merchant profile",
        route: "/merchant",
        learn: "Understand how merchant accounts and simulated payouts work.",
      },
      {
        step: 2,
        title: "Add products to your catalog",
        route: "/merchant/products",
        learn: "Create priced items ready for checkout.",
      },
      {
        step: 3,
        title: "Share and test a payment link",
        route: "/pay",
        learn: "See the customer checkout experience on /pay/[token] and /pay/qr.",
      },
      {
        step: 4,
        title: "Monitor incoming payments & disputes",
        route: "/transactions",
        learn: "Track settled orders and handle any buyer claims in /disputes.",
      },
    ],
  },
  developer: {
    role: "Developer",
    goal: "Integrate with TrustPay APIs, webhooks, and statement exports.",
    steps: [
      {
        step: 1,
        title: "Generate API keys & configure webhooks",
        route: "/settings/developer",
        learn: "Authenticate API calls and receive async payment/dispute events.",
      },
      {
        step: 2,
        title: "Explore workspace & team settings",
        route: "/settings/workspace",
        learn: "Understand organization-scoped permissions and ownership.",
      },
      {
        step: 3,
        title: "Test payment flows end-to-end",
        route: "/pay",
        learn: "Trigger checkouts, transfers, and webhooks using simulated funds.",
      },
      {
        step: 4,
        title: "Export reconciliation statements",
        route: "/settings/statements",
        learn: "Download CSV/PDF statements to verify ledger consistency.",
      },
    ],
  },
  admin: {
    role: "Admin / Risk Analyst",
    goal: "Configure risk rules, review fraud queues, resolve disputes, and run Lab simulations.",
    steps: [
      {
        step: 1,
        title: "Fund test accounts & run simulations",
        route: "/admin/lab",
        learn: "Use simulated top-ups and attack-lab scenarios safely.",
      },
      {
        step: 2,
        title: "Inspect and tune Risk Rules",
        route: "/admin/risk-rules",
        learn: "See how velocity and amount thresholds score transactions.",
      },
      {
        step: 3,
        title: "Work the Fraud Review queue",
        route: "/admin/fraud",
        learn: "Approve or block flagged payments.",
      },
      {
        step: 4,
        title: "Resolve escalated Disputes & check Audit Logs",
        route: "/admin/disputes",
        learn: "Issue final dispute decisions and verify the trail in /admin/audit.",
      },
    ],
  },
} as const;

export default defineTool({
  description:
    "Return a step-by-step TrustPay onboarding and learning checklist tailored to the user's role.",
  inputSchema: z.object({
    role: z
      .enum(["user", "merchant", "developer", "admin"])
      .default("user")
      .describe("The role the user wants to learn about."),
  }),
  async execute({ role }) {
    return CHECKLISTS[role];
  },
});
