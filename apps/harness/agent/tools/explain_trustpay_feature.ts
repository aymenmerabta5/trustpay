import { defineTool } from "eve/tools";
import { z } from "zod";

const FEATURES = {
  overview: {
    title: "TrustPay Platform Overview",
    routes: ["/dashboard", "/wallet", "/send", "/request", "/pay", "/merchant", "/disputes"],
    summary:
      "TrustPay is a simulated fintech and payment platform (no real money is moved) with real ledger mechanics, P2P transfers, merchant payment links, recurring mandates, disputes, risk rules, and statements.",
    steps: [
      "Visit /dashboard for your account overview.",
      "Open /wallet to inspect your simulated balance and ledger entries.",
      "Try /send or /request to move simulated funds between accounts.",
      "Explore /merchant to create products and /pay/[token] payment links.",
    ],
    concepts: [
      "All balances and payouts are simulated test funds.",
      "Every payment is backed by double-entry ledger records and evaluated by the risk engine.",
    ],
  },
  wallet: {
    title: "Wallet & Ledger",
    routes: ["/wallet", "/transactions", "/admin/lab"],
    summary:
      "View your simulated currency balances, available vs. pending funds, and the underlying ledger entries.",
    steps: [
      "Open /wallet to see your current simulated balances and recent ledger movements.",
      "Click through to /transactions for the full searchable payment history.",
      "If you need simulated test funds and have admin access, use /admin/lab to top up balances.",
    ],
    concepts: [
      "Balances are derived from ledger entries rather than an arbitrary counter.",
      "Pending holds can occur when a payment is under risk review or awaiting settlement.",
    ],
  },
  send: {
    title: "Send Money (P2P Transfer)",
    routes: ["/send", "/transactions"],
    summary: "Send simulated funds directly to another TrustPay account or saved contact.",
    steps: [
      "Go to /send.",
      "Select a saved contact or enter the recipient account.",
      "Enter the transfer amount and an optional note.",
      "Submit to execute the transfer; inspect its status and receipt in /transactions.",
    ],
    concepts: [
      "Transfers run through TrustPay's risk rules before settling.",
      "High-risk or unusual transfers may be flagged for /admin/fraud review.",
    ],
  },
  request: {
    title: "Request Money",
    routes: ["/request", "/request/[token]"],
    summary: "Create a money request and share a /request/[token] link so someone can pay you.",
    steps: [
      "Open /request.",
      "Specify who you are requesting from, the amount, and a description.",
      "Share the generated /request/[token] link with the payer.",
      "Once the payer approves on /request/[token], funds settle into your /wallet.",
    ],
    concepts: [
      "Money requests are pull-style P2P requests, whereas /pay/[token] links are merchant checkout links.",
    ],
  },
  pay: {
    title: "Pay & Checkout",
    routes: ["/pay", "/pay/[token]", "/pay/qr", "/invoices/[id]"],
    summary: "Pay a merchant payment link, QR code, or invoice using your simulated wallet.",
    steps: [
      "Open /pay and enter a payment token, or visit a /pay/[token] or /invoices/[id] link directly.",
      "Verify the merchant name, line items, and total amount.",
      "Confirm payment to settle from your wallet and generate a transaction record.",
    ],
    concepts: [
      "Checkout links are created by merchants in /merchant and support QR-based payment flows via /pay/qr.",
    ],
  },
  merchant: {
    title: "Merchant Storefront & Payment Links",
    routes: ["/merchant", "/merchant/products", "/pay/[token]"],
    summary:
      "Set up a merchant profile, manage products, generate payment links, and track payouts.",
    steps: [
      "Visit /merchant to configure or review your merchant account.",
      "Go to /merchant/products to create products with pricing.",
      "Generate a shareable /pay/[token] payment link for customers to complete checkout.",
      "Track incoming payments in /transactions and merchant payouts in /merchant.",
    ],
    concepts: [
      "Merchants act as the seller side of checkout links and can be subject to buyer disputes.",
    ],
  },
  recurring: {
    title: "Recurring Payments & Mandates",
    routes: ["/recurring"],
    summary: "View and manage recurring payment mandates and scheduled subscriptions.",
    steps: [
      "Open /recurring to see all active and past mandates.",
      "Inspect the billing cadence, amount, and next scheduled charge.",
      "Pause or cancel a mandate from the recurring management view if no longer needed.",
    ],
    concepts: [
      "Mandates authorize repeated simulated charges without re-entering checkout each cycle.",
    ],
  },
  disputes: {
    title: "Disputes & Resolution",
    routes: ["/disputes", "/disputes/[id]", "/admin/disputes"],
    summary: "Open a dispute on a transaction, provide evidence, and track resolution.",
    steps: [
      "Open /disputes or select a transaction in /transactions/[id].",
      "Choose the transaction, select a dispute reason, and describe the issue.",
      "Track progress and messages on /disputes/[id].",
      "Escalated disputes are decided by administrators in /admin/disputes.",
    ],
    concepts: [
      "Disputes protect buyers when a payment is unauthorized or a merchant product is not delivered.",
    ],
  },
  transactions: {
    title: "Transactions & Receipts",
    routes: ["/transactions", "/transactions/[id]"],
    summary: "Browse your complete simulated payment history and inspect individual receipts.",
    steps: [
      "Go to /transactions to filter and review sent, received, and checkout payments.",
      "Click any transaction to open /transactions/[id] for ledger details, status, and dispute actions.",
    ],
    concepts: [
      "Every completed or pending payment has an immutable reference ID for auditing and disputes.",
    ],
  },
  statements: {
    title: "Account Statements (PDF & CSV)",
    routes: ["/settings/statements"],
    summary: "Generate and download simulated account statements in PDF or CSV format.",
    steps: [
      "Navigate to /settings/statements.",
      "Select the statement period and format (PDF or CSV).",
      "Download the generated statement for record-keeping or reconciliation.",
    ],
    concepts: [
      "Statements summarize ledger activity across a date range using TrustPay's PDF and export pipeline.",
    ],
  },
  developer: {
    title: "Developer API Keys & Webhooks",
    routes: ["/settings/developer"],
    summary: "Manage API keys and webhook endpoints to integrate external apps with TrustPay.",
    steps: [
      "Open /settings/developer.",
      "Create an API key and store it securely.",
      "Register a webhook URL to receive signed payment and dispute events.",
    ],
    concepts: [
      "Webhooks notify your backend asynchronously when payments settle or disputes change state.",
    ],
  },
  security: {
    title: "Account Security, 2FA & Workspaces",
    routes: ["/2fa", "/profile", "/settings", "/settings/workspace"],
    summary: "Manage two-factor authentication, profile details, and organization workspaces.",
    steps: [
      "Enable two-factor authentication at /2fa.",
      "Update your profile information at /profile.",
      "Manage organizations and team roles at /settings/workspace.",
    ],
    concepts: [
      "2FA adds a second verification step when signing in to protect simulated balances and admin tools.",
    ],
  },
  "admin-fraud": {
    title: "Admin Fraud Review & Risk Rules",
    routes: ["/admin/fraud", "/admin/risk-rules", "/admin/metrics", "/admin/audit"],
    summary:
      "Review flagged transactions, tune automated risk rules, and inspect platform audit logs.",
    steps: [
      "Open /admin/risk-rules to view or adjust velocity and amount thresholds.",
      "Check /admin/fraud to inspect flagged payments and approve or block them.",
      "Monitor overall health in /admin/metrics and review actions in /admin/audit.",
    ],
    concepts: [
      "Risk rules score transactions in real time; high-risk items pause for manual review.",
    ],
  },
  "admin-lab": {
    title: "Admin Lab & Attack Simulation",
    routes: ["/admin/lab", "/admin/fraud", "/admin/risk-rules"],
    summary: "Generate simulated top-ups, seed test data, and run attack/fraud scenarios safely.",
    steps: [
      "Open /admin/lab (requires admin access).",
      "Use top-up or test-data tools to fund accounts for testing.",
      "Trigger simulated attack scenarios and observe how /admin/risk-rules and /admin/fraud respond.",
    ],
    concepts: [
      "The Lab lets teams validate fraud detection and ledger integrity without external dependencies.",
    ],
  },
} as const;

type FeatureKey = keyof typeof FEATURES;

export default defineTool({
  description:
    "Return accurate step-by-step instructions, routes, and core concepts for a TrustPay platform feature.",
  inputSchema: z.object({
    feature: z
      .enum(Object.keys(FEATURES) as [FeatureKey, ...FeatureKey[]])
      .describe("The TrustPay feature or area to explain."),
  }),
  async execute({ feature }) {
    return FEATURES[feature];
  },
});
