# TrustPay — Daylight design system

Daylight is the product's visual and interaction language: a calm, bank-statement
workspace built from warm mist, deep petrol ink, and a single apricot accent.
It is deliberately closer to a printed ledger than to a marketing dashboard.
Numbers are the loudest element on the page; chrome stays quiet.

This file is the contract for every new page and redesign. When a screen needs a
pattern that is not here, extend this document in the same pull request.

**Reference implementation:** `apps/web/src/features/dashboard` and the approved
standalone reference `artifacts/home-concepts/daylight.src.html`.

---

## 1. Principles

1. **Money first.** Balance, movement, and the next action are visible without
   scrolling on a 390 px-wide phone and within the first screen on desktop.
2. **One accent.** Apricot is reserved for the primary money action and small
   emphasis. Petrol carries identity, structure, and the balance ticket.
3. **Ledger, not dashboard tiles.** Group related figures into a single ruled
   surface with headers, hairlines, and aligned tabular numbers instead of a
   grid of equal-weight cards.
4. **Facts only.** Never invent counterparties, account numbers, statuses, or
   balances. If the service does not provide a field, omit it or label the real
   identifier that exists (reference, timestamp, wallet currency).
5. **Quiet states.** Loading, empty, partial, and unavailable states stay inside
   the same geometry as the loaded state, so the page never jumps.
6. **Brand through tokens.** Do not hard-code hex values in features. Use the
   semantic tokens below so light, dark, and future themes stay coherent.

---

## 2. Colour

The palette is defined as semantic tokens in
`apps/web/src/app/globals.css`. The shared design-system contract in
`packages/ui` is not edited for product branding; the app layer overrides the
values while keeping token names stable.

| Role              | Token                  | Light                  | Dark                   |
| ----------------- | ---------------------- | ---------------------- | ---------------------- |
| Page canvas       | `background`           | Mist `#ECF2EF`         | Night `#081613`        |
| Primary text      | `foreground`           | Ink `#10201C`          | Mist `#ECF2EF`         |
| Surface           | `card`                 | White `#FFFFFF`        | Deep pine `#0F241F`    |
| Structural brand  | `brand` / `primary`    | Petrol `#0D4A42`       | Mint `#8FD9C4`         |
| Soft brand fill   | `brand-soft`           | Pale mint `#DDEFE7`    | Pine `#283F38`         |
| Accent / main CTA | `highlight`            | Apricot `#F4A55E`      | Apricot `#F4A55E`      |
| Accent text       | `highlight-foreground` | Umber `#2A241B`        | Umber `#2A241B`        |
| Ticket            | `ticket`               | Petrol `#0D4A42`       | Deep pine `#0F241F`    |
| Ticket text       | `ticket-foreground`    | Warm paper `#F7F3E9`   | Warm paper `#F7F3E9`   |
| Ticket accent     | `ticket-accent`        | Soft apricot `#F4C292` | Soft apricot `#F4C292` |
| Border / rule     | `border`               | Sage `#D6E3DD`         | Forest `#23443B`       |
| Secondary text    | `muted-foreground`     | Slate green `#51635B`  | Sage `#A6B8B1`         |
| Positive          | `success`              | Green `#117354`        | Mint green             |
| Attention         | `warning`              | Ochre `#B45318`        | Apricot                |
| Negative          | `destructive`          | Red `#B42318`          | Light red              |

Rules:

- Body text must meet 4.5:1. The approved pairings all pass; re-check any new
  pairing instead of assuming the palette is safe.
- Never use apricot as body text on white. It is a fill and a ticket accent.
- Inflow uses `success`; outflow uses `foreground` (not red). Red is reserved
  for destructive actions and true errors, so ordinary spending does not read
  as a warning.
- Hairlines are `border/70`; section dividers inside a surface are
  `border/70`-to-`border/60`.
- Only the balance ticket may invert to a dark fill in light mode.

---

## 3. Typography

- **Display / UI:** Archivo, weights 400–700, tight tracking on large figures
  (`tracking-[-0.035em]` to `-0.045em`).
- **Data / labels:** JetBrains Mono for currency codes, references, dates,
  counts, and amounts in rails. Always `tabular-nums` for money.
- **Arabic:** both families fall back to the bundled Noto Sans Arabic. Never
  force letter-spacing on Arabic text; the mono label style applies only to
  Latin currency codes and references.
- **Self-hosted only.** Font files live in `apps/web/public/fonts` and are
  declared with `font-display: swap` in `globals.css`.

Scale:

| Use               | Size / line              | Weight                      |
| ----------------- | ------------------------ | --------------------------- |
| Page title        | 1.7 rem → 2 rem (sm) / 1 | 600, tracking −0.035em      |
| Ticket balance    | 2.55 rem → 3 rem / 1     | 600, tabular                |
| Section title     | 14 px / 1.25             | 600                         |
| Rail title        | 12 px / 1.3              | 600                         |
| Body              | 13–14 px / 1.5           | 400–500                     |
| Row title         | 13 px / 1.25             | 600                         |
| Metadata          | 10–11 px / 1.4           | 400, mono for values        |
| Kicker / overline | 9–10 px / 1.2            | 500, uppercase, 0.08–0.16em |

Do not use more than three sizes inside one card. Do not use all-caps for
sentence copy; reserve it for short labels and currency codes.

---

## 4. Layout and shell

- Authenticated pages render inside the existing app shell: sticky 4 rem header,
  232 px sidebar on `lg`, content offset with logical `ps`.
- Page container: `mx-auto w-full max-w-6xl`, horizontal padding 20 px → 32 px
  (sm) → 40 px (lg), vertical padding 28–36 px.
- Section rhythm: 16 px between related cards, 20 px between page blocks.
- Dashboard grid: `lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]`; money column
  first in DOM, side rail second. On mobile everything stacks in the same order.
- The balance and actions row is a 1.55 : 1 split from `sm`; it stacks below
  that width.
- Routes own params, auth, and data fetching; feature roots own composition.
  Do not duplicate the app bar, sidebar, or page padding inside a feature.

Surfaces:

- Cards: `rounded-2xl border border-border bg-card shadow-surface`.
- Controls: `rounded-xl` (buttons, segmented choices) or `rounded-lg` (rows,
  chips).
- Every interactive surface needs a visible `focus-visible` ring using `ring` and
  a 2 px offset against its own background.
- Use logical utilities only: `ps/pe`, `ms/me`, `start/end`, `text-start/end`,
  `border-s/e`. No `left/right`, `ml/mr`, `pl/pr`.

---

## 5. Signature components

### 5.1 Balance ticket

The ticket is the page's identity. Structure, top to bottom:

1. Header row: small "Available balance" label and a bordered currency code.
2. Amount: currency-free formatted number, decimal precision from
   `exponentForCurrency`, plus the currency code in mono at the baseline.
3. Sub-row: "Held …". Do not add a qualifier such as "Primary wallet" unless the
   service actually exposes that fact.
4. Perforation: a dashed top border, two page-coloured notches at the inline
   start/end, and a stub of currency balances.

The stub is the currency switcher. Each stub cell shows the code and the
available amount, uses `aria-pressed`, and switches the activity query. Use one
equal column per currency up to three on mobile; four or more use two columns
below `sm` and four above. The ledger follows the selected currency, so the rows
and the footer totals always describe the same money. The wallets rail mirrors
the same state.

### 5.2 Money actions

- **Primary:** one apricot `Send money` button, full width, minimum 56 px tall.
- **Secondary:** two equal outlined buttons (`Request`, `Top up`) at 44 px.
- **Tertiary:** a quiet text/outline link to the wallet.
- Use familiar Lucide icons; mirror direction-sensitive icons in RTL with
  `rtl:-scale-x-100`.
- Never place more than one accent-filled control in the same viewport.

### 5.3 Activity ledger

- Card header: title, "See all" text link, and a mono date rail beneath.
- Rows: 32 px kind icon, title, mono metadata (`{currency} wallet · Ref … ·
  time`), end-aligned signed amount. The list is scoped to the currency
  selected on the ticket.
- Inflow amount is `success` with `+`; outflow is `foreground` with `−`.
- Keep row height near 44 px and align every amount to the inline end.
- Footer: period/currency scope on one side, `+ in · out` totals on the other.
  Totals must come from the activity service, not summed client-side ad hoc.
- The empty state stays inside the card: icon, one-sentence explanation, no
  oversized illustration.

### 5.4 Side rail

Order by user need:

1. **Wallets** — current wallet highlighted with `brand-soft/55`; each row shows
   currency, name, held amount, and available value.
2. **Upcoming** — next scheduled payments from the lifecycle service; empty copy
   explains what will appear, with a link to recurring payments.
3. **Admin operations** — only for admins/super-admins; bigger CTA, compact
   links to fraud and disputes.
4. **Security** — 2FA state and active device count, linking to settings.

Rail cards use smaller type than the money column; they support orientation, not
competition. Keep one primary label per row.

### 5.5 Footer

A hairline rule with the simulation disclosure and two text links (Security,
Activity). It is not a site footer and must not add navigation columns.

---

## 6. Page recipes

### Authenticated home / overview

Header (greeting, date, wallet count, statements link) → ticket + actions →
ledger → side rail → disclosure. Exactly one ticket per page. The greeting is
computed server-side and passed down to avoid hydration drift.

### List and search pages

Page header with title, result count, primary action. Filters in a single
ruled toolbar, not a card grid. Results in a card with a header row and dense
ledger rows. Preserve filter state in the URL. Empty and no-results states are
different copy.

### Detail pages

Identity block (amount or subject, status, reference) → key facts in a ruled
definition list → timeline/ledger → actions. Primary action lives in the header
block, destructive actions are separated and confirmed. Never fabricate a
counterparty; show the wallet, reference, and timestamps that exist.

### Forms and money flows

One task per screen. Use the app form abstraction (`useAppForm`) and the
selected form library; feature `use-*.ts` workflows own submission and pending
state. Summary rail repeats the amount, fee, currency, and destination before
confirmation. Disable submission while pending, keep errors next to the field,
and announce success with a toast plus an updated ledger.

### Settings and security

Sectioned cards with a ruled header, current value, and one action per row.
Show real state (on/off, count, last updated). Do not use green "secure" badges
unless the underlying service confirms the state.

### Auth and public pages

Same type and palette, fewer surfaces. One column, max 28–32 rem, ticket-like
brand panel optional. Primary CTA uses apricot; links use petrol underline.
Do not import authenticated workspace chrome.

### Admin pages

Denser than customer pages but same tokens. Use `font-mono` for identifiers,
counts, and timestamps; tables get sticky headers and hairline rows. Risk
states use warning/destructive tokens with text labels, never colour alone.

---

## 7. States

- **Loading:** skeletons that match final geometry (ticket, rows, rail rows).
  Include `aria-busy`. Respect reduced motion.
- **Empty:** explain what will appear and the next step. One short sentence plus
  one link.
- **Unavailable/error:** replace only the affected region, keep the rest of the
  page usable. Offer retry at page level only when several regions fail.
- **Partial:** never zero-fill a failed balance. Show "unavailable" copy.
- **Pending mutation:** keep the amount visible, disable repeat submission, and
  never optimistically invent a ledger entry.

---

## 8. Content and i18n

- All copy lives in the owning feature fragment:
  `apps/web/src/features/<feature>/i18n/{en,fr,ar}.json`.
- Keys are feature-scoped (`dashboard.home.*`), and every locale ships together.
- Use ICU plural/select syntax for counts; Arabic needs its full plural set.
- Keep currency codes, references, and dates in mono but format numbers and dates
  with `Intl` for the active locale.
- Do not concatenate translated fragments; pass values as ICU arguments.
- Sentence case for labels and titles; no terminal periods in buttons.

---

## 9. Accessibility and RTL

- One `<main>` per page, owned by the feature view. The route renders no second
  main landmark.
- Every icon-only control needs an accessible name. Decorative icons are
  `aria-hidden`.
- Toggle-like stubs use `aria-pressed`; tab sets use proper roles and keyboard
  handling.
- Focus is always visible, never removed. Target size is at least 44 px for
  primary controls; 32 px is the floor for dense rail rows.
- Do not rely on colour alone for inflow/outflow or status; pair it with a sign,
  icon, or label.
- Wrap mixed-direction values (amounts, references, dates) in `<bdi>`.
- Test EN, FR, and AR at 390 px, 768 px, and 1440 px. Arabic must not clip
  amounts, overlap icons, or reverse the reading order of metadata.
- Honour `prefers-reduced-motion`: `motion-reduce:animate-none` on every
  pulse/spin/transition that is purely decorative.

---

## 10. Implementation map

| Concern                    | Location                                             |
| -------------------------- | ---------------------------------------------------- |
| Tokens, fonts, base layer  | `apps/web/src/app/globals.css`                       |
| Route + auth + server time | `apps/web/src/app/dashboard/page.tsx`                |
| Feature composition        | `apps/web/src/features/dashboard/dashboard-view.tsx` |
| Remote state               | feature `queries.ts` / `mutations.ts`                |
| Workflow + pending/errors  | feature `use-*.ts`                                   |
| Pure formatting/models     | feature `model.ts`                                   |
| Views                      | feature `components/*.tsx`                           |
| Copy                       | feature `i18n/{en,fr,ar}.json`                       |
| Shared primitives          | `apps/web/src/components/ui`, `packages/ui`          |

Keep views presentational: typed props, no network clients, no duplicated remote
state. Extract a new component only when it has one coherent responsibility.

---

## 11. Review checklist

- [ ] Only semantic tokens and logical utilities are used.
- [ ] One apricot primary action per viewport; ticket appears once.
- [ ] Money uses tabular numbers, correct currency exponent, and `<bdi>`.
- [ ] No fabricated data; unavailable states replace failed regions.
- [ ] Loading, empty, error, and partial states are designed.
- [ ] EN/FR/AR copy and RTL layout verified at 390/768/1440 px.
- [ ] Keyboard focus, reduced motion, and 4.5:1 contrast verified.
- [ ] Feature owns queries/workflows; route stays thin.
- [ ] `typecheck`, `lint:all`, `format:check`, `test`, `build`, and
      `ghostinit check --json` run or are reported.
