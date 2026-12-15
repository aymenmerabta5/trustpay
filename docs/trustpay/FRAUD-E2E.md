# C1 fraud end-to-end tests

Playwright drives the real C1 surfaces on both clients:

| Project  | Target                                                        | Specs                          |
| -------- | ------------------------------------------------------------- | ------------------------------ |
| `setup`  | Next app on `http://localhost:3000`                           | signs in the seeded admin once |
| `web`    | Next app                                                      | `e2e/web/*.spec.ts`            |
| `mobile` | Expo web export behind a same-origin proxy on `:8081`         | `e2e/mobile/*.spec.ts`         |
| `demo`   | headed Chromium walkthrough (opt-in with `PLAYWRIGHT_DEMO=1`) | `e2e/demo/*.spec.ts`           |

## What is covered

Web (`e2e/web`):

- Admin guard, four console tabs, simulated badge.
- Metrics separation: model flags, human confirmations, false alarms and
  simulated dispositions are distinct; benchmark values and caveat.
- QR detector: approve, review/challenge, hard-case burst, SIM-swap block,
  reason codes, customer safety copy and DZD cost breakdown.
- QR integrity: verified merchant, dynamic/static codes, gallery warning,
  tampered CRC and URL-scheme hard rejects.
- Analyst queue: filters, case evidence, hash-chained decision log,
  claim/release, human `confirmed_fraud`, false alarm (`legitimate`),
  simulated disposition excluded from human metrics, supervisor-only override.
- Risk operations: alert review with a required note, account lock/unlock,
  blacklist add/remove.

Mobile (`e2e/mobile`):

- Admin shell reaches the fraud, analyst and rules tabs.
- Analyst queue on the Expo web client: select a case, claim it, record a
  disposition and see it in the decision log.
- Status filters narrow the queue.

The demo (`e2e/demo`) walks the whole C1 story in a headed browser with
captions, screenshots and a video: approve, hard case, tampered QR, queue
claim, human disposition, metrics, then the same analyst queue on mobile.

## Prerequisites

1. PostgreSQL is running and migrated (`bun run db:migrate` or `db:push`).
2. Demo data is seeded: `bun run seed:trustpay` (users, merchant, rules and the
   C1 queue). The seeded admin is `admin@trustpay.test` / `TrustPay123!`.
3. `.env.local` is present (see `.env.example`).

The suite creates its own queue items through `scoreQrPayment` with unique
subject ids and asserts metrics as deltas, so it can run repeatedly against the
same demo database. It does not reset data.

## Running

Production mode is recommended (and is what the timings below assume):

```bash
bun run --cwd apps/web build     # once, or after app changes
bun run --cwd apps/web e2e:web
bun run --cwd apps/web e2e:mobile
bun run --cwd apps/web e2e:demo  # headed walkthrough
```

`bun run --cwd apps/web e2e` runs web + mobile. The Playwright config starts the
Next production server (`bun run start`) and the mobile proxy automatically
when they are not already running.

Useful environment overrides:

- `E2E_WEB_URL` (default `http://localhost:3000`)
- `E2E_MOBILE_URL` (default `http://localhost:8081`)
- `PLAYWRIGHT_DEMO=1` to include the demo project

Development mode also works (`bun run dev` in the web app), but Next's first
compile of the risk RPC graph can take minutes; production is far more stable.

## How the mobile project works

Expo web is the real React Native client rendered by React Native Web. The
proxy in `e2e/mobile-server/serve.ts`:

1. exports `apps/mobile` to `apps/mobile/.expo/e2e-web` with
   `EXPO_PUBLIC_API_URL` pointing at the proxy (rebuilt when the URL changes);
2. serves the static bundle with SPA fallback;
3. forwards `/api/*` to the Next app, rewriting `Origin` so Better Auth and the
   oRPC request-security boundary see a same-origin request.

The authenticated `storageState` captured by the setup project is reused by
both the web and mobile projects (cookies are host-scoped, not port-scoped).

## CI

E2E is intentionally not part of the blocking `ci.yml` job yet: it needs a
seeded PostgreSQL service, a production build and the Expo export. The
commands above are CI-ready; run them in a dedicated job with a Playwright
Chromium install (`bun run --cwd apps/web e2e:install`) when you want that gate.
