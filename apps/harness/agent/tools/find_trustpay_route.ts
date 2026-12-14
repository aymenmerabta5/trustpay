import { defineTool } from "eve/tools";
import { z } from "zod";

interface RouteEntry {
  route: string;
  label: string;
  audience: "user" | "merchant" | "developer" | "admin";
  keywords: readonly string[];
  description: string;
}

const ROUTES: readonly RouteEntry[] = [
  {
    route: "/dashboard",
    label: "Dashboard",
    audience: "user",
    keywords: ["home", "overview", "start", "summary", "dashboard"],
    description: "Main account overview and starting point after sign-in.",
  },
  {
    route: "/wallet",
    label: "Wallet",
    audience: "user",
    keywords: ["wallet", "balance", "funds", "money", "ledger", "top up", "topup"],
    description: "View simulated balances and underlying ledger entries.",
  },
  {
    route: "/send",
    label: "Send money",
    audience: "user",
    keywords: ["send", "transfer", "p2p", "pay someone", "contact"],
    description: "Send simulated money to another TrustPay account or saved contact.",
  },
  {
    route: "/request",
    label: "Request money",
    audience: "user",
    keywords: ["request", "ask", "collect", "link", "split"],
    description: "Request simulated money from another user and share a /request/[token] link.",
  },
  {
    route: "/transactions",
    label: "Transactions",
    audience: "user",
    keywords: ["transaction", "history", "receipt", "activity", "ledger", "refund"],
    description:
      "Browse simulated payment history and inspect transaction details at /transactions/[id].",
  },
  {
    route: "/pay",
    label: "Pay",
    audience: "user",
    keywords: ["pay", "checkout", "invoice", "qr", "payment link", "token"],
    description:
      "Pay a merchant payment link (/pay/[token]), QR code (/pay/qr), or invoice (/invoices/[id]).",
  },
  {
    route: "/merchant",
    label: "Merchant",
    audience: "merchant",
    keywords: ["merchant", "store", "product", "sell", "payout", "payment link", "checkout link"],
    description:
      "Manage merchant profile, payouts, payment links, and products (/merchant/products).",
  },
  {
    route: "/recurring",
    label: "Recurring payments",
    audience: "user",
    keywords: ["recurring", "subscription", "mandate", "autopay", "schedule"],
    description: "View and manage recurring payment mandates and subscriptions.",
  },
  {
    route: "/disputes",
    label: "Disputes",
    audience: "user",
    keywords: ["dispute", "chargeback", "claim", "problem", "unauthorized", "refund"],
    description: "Open a payment dispute or track existing cases at /disputes/[id].",
  },
  {
    route: "/settings/statements",
    label: "Statements",
    audience: "user",
    keywords: ["statement", "pdf", "csv", "export", "report", "download"],
    description: "Generate and download PDF or CSV account statements.",
  },
  {
    route: "/settings/developer",
    label: "Developer",
    audience: "developer",
    keywords: ["api", "key", "webhook", "developer", "integration", "sdk"],
    description: "Manage API keys and webhook endpoints for TrustPay integrations.",
  },
  {
    route: "/2fa",
    label: "Two-factor authentication",
    audience: "user",
    keywords: ["2fa", "two-factor", "mfa", "totp", "security", "authenticator"],
    description: "Configure and verify two-factor authentication.",
  },
  {
    route: "/settings/workspace",
    label: "Workspaces",
    audience: "user",
    keywords: ["workspace", "organization", "team", "org", "member", "role"],
    description: "Manage organizations, workspaces, and team memberships.",
  },
  {
    route: "/admin/fraud",
    label: "Fraud review",
    audience: "admin",
    keywords: ["fraud", "flagged", "review", "risk", "block", "approve", "admin"],
    description: "Review flagged transactions and fraud signals.",
  },
  {
    route: "/admin/risk-rules",
    label: "Risk rules",
    audience: "admin",
    keywords: ["risk", "rule", "threshold", "velocity", "scoring", "policy"],
    description: "Configure automated transaction risk rules.",
  },
  {
    route: "/admin/disputes",
    label: "Admin disputes",
    audience: "admin",
    keywords: ["admin dispute", "escalated", "resolve", "decision"],
    description: "Review escalated disputes and issue administrator decisions.",
  },
  {
    route: "/admin/lab",
    label: "Lab",
    audience: "admin",
    keywords: ["lab", "test", "seed", "top-up", "topup", "attack", "simulate"],
    description: "Simulated top-ups, test-data tools, and attack-simulation scenarios.",
  },
  {
    route: "/admin/metrics",
    label: "Metrics",
    audience: "admin",
    keywords: ["metrics", "analytics", "volume", "stats", "kpi"],
    description: "View platform-wide simulated payment and risk metrics.",
  },
  {
    route: "/admin/audit",
    label: "Audit log",
    audience: "admin",
    keywords: ["audit", "log", "compliance", "trail"],
    description: "Inspect the administrative and security audit log.",
  },
];

export default defineTool({
  description:
    "Find the exact TrustPay route(s) for a user's goal (e.g. 'send money', 'download statement', 'create payment link', 'test fraud rules').",
  inputSchema: z.object({
    goal: z.string().min(1).describe("What the user wants to do or find in TrustPay."),
  }),
  async execute({ goal }) {
    const query = goal.toLowerCase();
    const tokens = query.split(/\s+/).filter(Boolean);

    const scored = ROUTES.map((entry) => {
      let score = 0;
      for (const kw of entry.keywords) {
        if (query.includes(kw)) score += 3;
        else if (tokens.some((token) => kw.includes(token) || token.includes(kw))) score += 1;
      }
      if (entry.label.toLowerCase().includes(query)) score += 2;
      return { entry, score };
    })
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 4)
      .map(({ entry }) => ({
        route: entry.route,
        label: entry.label,
        audience: entry.audience,
        description: entry.description,
      }));

    if (scored.length === 0) {
      return {
        matches: [
          {
            route: "/dashboard",
            label: "Dashboard",
            audience: "user" as const,
            description: "Start at /dashboard to browse all TrustPay sections.",
          },
        ],
        note: "No exact keyword match; start at /dashboard or clarify what you want to accomplish.",
      };
    }

    return { matches: scored };
  },
});
