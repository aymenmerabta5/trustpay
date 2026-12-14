---
description: Use whenever helping a user understand, navigate, or use the TrustPay platform, including wallets, transfers, payment links, merchant tools, recurring mandates, disputes, risk rules, statements, or admin/lab features.
---

# TrustPay Platform Guide

TrustPay is a **simulated fintech and payment platform** (no real money is moved). Every balance, transfer, payment link, dispute, and risk rule runs against a real application ledger and workflow engine so users, merchants, developers, and risk analysts can learn and test end-to-end payment flows safely.

## Core Mental Model

1. **Everything is simulated**: Balances and payouts are simulated test funds. Users can explore freely without financial risk.
2. **Ledger-backed**: Every wallet top-up, transfer, checkout payment, and refund records ledger entries and appears in `/transactions`.
3. **Risk-aware**: Transfers and checkouts pass through TrustPay's risk engine (`/admin/risk-rules` and `/admin/fraud`).
4. **Role-aware**:
   - **Personal users** manage balances, send/request money, pay links, set up recurring mandates, and open disputes.
   - **Merchants** create products, generate payment links/QR codes, and track payouts.
   - **Developers** manage API keys, webhooks, and download CSV/PDF statements.
   - **Admins / Risk analysts** review fraud queues, configure risk rules, resolve escalated disputes, inspect audit logs, and run test scenarios in the Lab.

## User Workflows & Routes

### 1. Dashboard (`/dashboard`)

- Starting point after signing in. Shows account summary and quick navigation to TrustPay features.

### 2. Wallet (`/wallet`)

- **What it does**: View your simulated currency balances and underlying ledger entries.
- **How to use**: Open `/wallet` to inspect available vs. pending funds and recent ledger activity. To add simulated funds for testing, an admin can use `/admin/lab`.

### 3. Send Money (`/send`)

- **What it does**: P2P transfer of simulated funds to another TrustPay account or saved contact.
- **How to use**:
  1. Go to `/send`.
  2. Choose a recipient (by account/email/handle or saved contact).
  3. Enter the amount and optional note/reference.
  4. Confirm the transfer. It is immediately evaluated by the risk engine and recorded in `/transactions`.

### 4. Request Money (`/request` and `/request/[token]`)

- **What it does**: Ask another TrustPay user to pay you, generating a shareable request link (`/request/[token]`).
- **How to use**:
  1. Go to `/request`.
  2. Enter the payer, amount, and reason.
  3. Share the generated `/request/[token]` link. When the recipient opens it and approves, funds settle into your wallet.

### 5. Pay & Checkout (`/pay`, `/pay/[token]`, `/pay/qr`, `/invoices/[id]`)

- **What it does**: Pay a merchant payment link, scan/open a QR payment, or settle an invoice.
- **How to use**:
  - Open `/pay` to enter or paste a payment token/link, or visit `/pay/[token]` directly.
  - Review the merchant, amount, and invoice details, then confirm payment from your wallet.

### 6. Transactions (`/transactions` and `/transactions/[id]`)

- **What it does**: Full searchable history of sent transfers, received payments, checkouts, and refunds.
- **How to use**: Click any row to open `/transactions/[id]` for the full breakdown, ledger reference, status, and receipt/dispute actions.

### 7. Merchant Storefront (`/merchant` and `/merchant/products`)

- **What it does**: Manage your merchant profile, product catalog (`/merchant/products`), payment links, and simulated payouts.
- **How to use**:
  1. Visit `/merchant` to set up or inspect your merchant profile.
  2. Add products in `/merchant/products`.
  3. Generate shareable `/pay/[token]` payment links or QR codes for customers.

### 8. Recurring Payments (`/recurring`)

- **What it does**: View and manage active recurring payment mandates and subscriptions.
- **How to use**: Open `/recurring` to inspect cadence, next billing date, status, or cancel a mandate.

### 9. Disputes (`/disputes` and `/disputes/[id]`)

- **What it does**: Challenge a transaction, submit evidence/notes, and track resolution.
- **How to use**:
  1. Open `/disputes` (or start from a transaction in `/transactions/[id]`).
  2. Select the transaction, choose a dispute reason, and submit details.
  3. Track status updates on `/disputes/[id]`. Escalated disputes are reviewed by admins in `/admin/disputes`.

### 10. Account, Security, Developer & Statements

- **Profile (`/profile`)**: Manage display details and account identity.
- **Two-Factor Authentication (`/2fa`)**: Enable or verify 2FA for stronger account security.
- **Settings (`/settings`) & Workspaces (`/settings/workspace`)**: Manage preferences, organizations, and team memberships.
- **Developer (`/settings/developer`)**: Create and manage API keys and webhook endpoints for integrating with TrustPay.
- **Statements (`/settings/statements`)**: Generate and download PDF or CSV account statements.
- **Notifications (`/notifications`) & Jobs (`/jobs`)**: View account alerts and background job statuses.

## Admin & Risk Operations Routes

- **Fraud Review (`/admin/fraud`)**: Inspect flagged transactions and risk signals; approve or block queued items.
- **Risk Rules (`/admin/risk-rules`)**: Configure automated rules (velocity, amount thresholds, etc.) that score transactions.
- **Admin Disputes (`/admin/disputes`)**: Review escalated buyer/merchant disputes and issue final decisions.
- **Lab (`/admin/lab`)**: Simulated top-ups, test-data generators, and attack-simulation tools for testing fraud & risk rules.
- **Metrics (`/admin/metrics`)**: Platform-wide volume, approval, and risk metrics.
- **Audit Log (`/admin/audit`)**: Immutable log of administrative and security-sensitive actions.
- **User Management (`/admin/users`)**: View, create, and manage user roles and account status.

## Teaching & Guidance Principles

1. **Be concrete**: Always name the exact TrustPay page path (e.g. `/send`, `/merchant/products`, `/disputes`) and clear numbered steps.
2. **Explain the "why"**: Briefly explain how the underlying concept works (e.g., why a transaction might be held for `/admin/fraud` review, or how a `/request/[token]` link differs from a `/pay/[token]` merchant link).
3. **Never fabricate live data**: Do not invent account balances, transaction IDs, or dispute statuses—direct the user to the exact page (`/wallet`, `/transactions`, `/disputes`) where they can view their live data.
4. **Suggest a next step**: End explanations with a practical next action the user can try right now in TrustPay.
