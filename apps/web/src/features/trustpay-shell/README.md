# TrustPay shell (Wave 0 placeholders)

This feature owns the Wave 0 placeholder screens for every TrustPay route so
slice agents can plug in without touching shared files. **No data fetching,
no workflows** — `placeholder-screen.tsx` renders an empty state plus the
simulated-money disclaimer.

## Route → placeholder file map (what each later agent replaces)

Thin route files delegate to `TrustpayShellPlaceholder`. A slice agent
replaces its route file's delegation with its real feature screen (new
feature folder per AGENTS.md frontend boundaries) and deletes/ignores the
placeholder route key in `routes.ts`.

| Route                | Route file                           | Placeholder key     | Replaced by (Wave 1 slice)                    |
| -------------------- | ------------------------------------ | ------------------- | --------------------------------------------- |
| `/wallet`            | `src/app/wallet/page.tsx`            | `wallet`            | Wallet/balances slice                         |
| `/send`              | `src/app/send/page.tsx`              | `send`              | Send slice                                    |
| `/request`           | `src/app/request/page.tsx`           | `request`           | Request-money slice                           |
| `/request/[token]`   | `src/app/request/[token]/page.tsx`   | `requestToken`      | Request-money slice                           |
| `/transactions`      | `src/app/transactions/page.tsx`      | `transactions`      | Transactions slice                            |
| `/transactions/[id]` | `src/app/transactions/[id]/page.tsx` | `transactionDetail` | Transactions slice                            |
| `/pay`               | `src/app/pay/page.tsx`               | `pay`               | Pay/checkout slice                            |
| `/pay/[token]`       | `src/app/pay/[token]/page.tsx`       | `payToken`          | Pay/checkout slice                            |
| `/merchant`          | `src/app/merchant/page.tsx`          | `merchant`          | Merchant slice                                |
| `/recurring`         | `src/app/recurring/page.tsx`         | `recurring`         | Recurring slice                               |
| `/disputes`          | `src/app/disputes/page.tsx`          | `disputes`          | Disputes slice                                |
| `/disputes/[id]`     | `src/app/disputes/[id]/page.tsx`     | `disputeDetail`     | Disputes slice                                |
| `/admin/fraud`       | `src/app/admin/fraud/page.tsx`       | `adminFraud`        | Admin/risk slice (admin layout guard applies) |
| `/admin/risk-rules`  | `src/app/admin/risk-rules/page.tsx`  | `adminRiskRules`    | Admin/risk slice                              |
| `/admin/disputes`    | `src/app/admin/disputes/page.tsx`    | `adminDisputes`     | Admin/disputes slice                          |
| `/admin/lab`         | `src/app/admin/lab/page.tsx`         | `adminLab`          | Lab slice                                     |
| `/admin/metrics`     | `src/app/admin/metrics/page.tsx`     | `adminMetrics`      | Metrics slice                                 |
| `/admin/audit`       | `src/app/admin/audit/page.tsx`       | `adminAudit`        | Audit slice                                   |

Navigation entries live in `routes.ts` (`TRUSTPAY_USER_NAVIGATION`,
`TRUSTPAY_ADMIN_NAVIGATION`) and are rendered by
`src/components/workspace-navigation.tsx` (admin section only for
`role === "admin"`, matching the existing guard pattern there; the routes
themselves inherit the guard in `src/app/admin/layout.tsx`).

> Integrator note (updated Wave 1, A12-W1): `src/features/app-shell/navigation-model.ts`
> now registers these routes as workspace sections (`TRUSTPAY_WORKSPACE_SECTIONS`,
> matched before the base sections) so the app shell shows the workspace
> sidebar and the TrustPay header title on them instead of the public layout.

## i18n fragments

- Base catalogs: `apps/web/messages/{en,fr,ar}.json` — Wave 0 added only the
  `trustpay` namespace (app name, disclaimer, `nav.*`, `marketing.*`).
- Feature fragments: `src/features/<feature>/i18n/{en,fr,ar}.json`, one
  top-level namespace per feature, all three locales with identical keys.
  This folder's demo fragment (`trustpayShell` namespace) is the sample.
- Merging: deep-merged onto the base catalog at request time by
  `src/i18n/request.ts` via `src/i18n/merge-feature-messages.ts`
  (alphabetical feature order; fragment wins on conflict).
- Validate without booting: `bun apps/web/scripts/merge-messages.ts`
  (repo root) — checks JSON validity and en/fr/ar key parity of the merged
  catalogs and of each fragment. It writes nothing.
- The typed surface-translation wrappers (`src/lib/translations*.ts`) do not
  know the `trustpay`/`trustpayShell` namespaces; Wave 0 code uses
  `getTranslations`/`useTranslations` from `next-intl` directly for those
  namespaces (precedent: `locale-switcher.tsx`). Integrator may extend the
  surface key types in Wave 3.

## Brand tokens

`packages/ui` (`src/styles/theme.css`, `src/index.ts`): additive
`--brand`, `--brand-foreground`, `--brand-soft` (Tailwind: `text-brand`,
`bg-brand-soft`, …) in light and dark, plus the `trustPayBrand` TS export
used by the manifest/viewport. No existing token was changed.
