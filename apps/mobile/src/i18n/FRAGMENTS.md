# Mobile i18n fragments — convention (Wave 0)

## Current setup (inspected Wave 0)

Mobile catalogs are single global files, loaded by the platform i18n
provider (`src/lib/i18n`):

- `src/i18n/messages/en.json`
- `src/i18n/messages/fr.json`
- `src/i18n/messages/ar.json`

There is **no runtime fragment merging on mobile yet**. Wave 0 only added the
`trustpay` namespace (app name, simulated-money disclaimer, nav section
labels) to each of those three files, additively, with identical key sets in
en/fr/ar.

## Planned fragment convention (for slice agents, Wave 1+)

Mirror the web convention (`apps/web/src/features/<feature>/i18n/{en,fr,ar}.json`,
deep-merged at request time by `apps/web/src/i18n/merge-feature-messages.ts`):

- A mobile feature that needs its own copy ships
  `src/features/<feature>/i18n/{en,fr,ar}.json` with **one top-level namespace
  per feature** (e.g. `"trustpayWallet": { ... }`).
- All three locales must ship together with identical key sets.
- Until a runtime merger lands in the mobile provider, the integrator
  (Wave 3) copies fragment keys into the single catalog files above in a
  dedicated commit — slice agents must not edit the global catalogs in
  parallel to avoid conflicts; they own only their feature fragment files.
- When the runtime merger is added, it should reuse the web semantics:
  base catalog first, fragments deep-merged on top in alphabetical feature
  order, fragment wins on conflict.

## Wave 1 update (A12-W1)

- Slice fragments now ship at `src/features/<feature>/messages/{en,fr,ar}.json`
  (the Wave 1 brief's folder name; this supersedes the `i18n/` wording above).
- Runtime merge landed for the shell-owned namespaces: `src/lib/i18n-model.ts`
  statically deep-merges the `appShell` and `biometric` fragments onto the base
  catalogs (alphabetical order, fragment wins). Other slices' fragments are
  folded into the base catalogs by the integrator — no slice edits the base
  catalogs directly.
- Validate without booting (tolerates features with no `messages/` folder):
  `bun apps/mobile/scripts/merge-messages.ts` — checks JSON validity, per-feature
  en/fr/ar key parity, and merged cross-locale parity. Add `--write` to fold all
  fragments into `src/i18n/messages/{en,fr,ar}.json` at integration checkpoints.

## Planned TrustPay tabs (not added in Wave 0)

`app/_layout.tsx` delegates to `src/components/providers.tsx`, which renders
an explicit expo-router `Stack` (no tab bar). Adding tabs/screens requires
editing `providers.tsx` and creating `app/<route>.tsx` files, which were
outside Wave 0 ownership. Planned authenticated tabs for the integrator:

- Wallet, Send, Request, Transactions, Pay, Merchant, Recurring, Disputes

Web placeholder routes for all of these already exist under
`apps/web/src/app/{wallet,send,request,transactions,pay,merchant,recurring,disputes}/`.
