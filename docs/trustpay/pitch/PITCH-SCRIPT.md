# TrustPay — 5:00 pitch script

> Companion to [`trustpay-pitch.pptx`](./trustpay-pitch.pptx) — the deck is native
> PowerPoint with editable text, the live screenshots, and speaker notes on every
> slide. 9 slides: 7 for the pitch, 2 appendix for Q&A. Everything here is grounded
> in this repository; where the data is simulated, the script says so.

## Open the deck

```powershell
start docs\trustpay\pitch\trustpay-pitch.pptx
```

Presenter notes are in **View → Notes** (or the Notes pane under each slide).
The 16:9 deck is built at 13.333 × 7.5 in, so it presents full-screen without
letterboxing.

**Browser fallback.** [`trustpay-pitch.html`](./trustpay-pitch.html) is the
original self-contained build; [`trustpay-pitch.pdf`](./trustpay-pitch.pdf) is
the print backup.

```powershell
start docs\trustpay\pitch\trustpay-pitch.html
```

In the browser build:

| Key         | Action                                                |
| ----------- | ----------------------------------------------------- |
| `→` `Space` | Next slide                                            |
| `←`         | Previous slide                                        |
| `N`         | Speaker notes (the exact lines for the current slide) |
| `T`         | Start / pause the 5:00 timer (click it too)           |
| `R`         | Reset the timer                                       |
| `F`         | Fullscreen                                            |

Deep links work: `trustpay-pitch.html#s4` opens slide 4.

---

## The 5:00 run of show

| Time      | Slide         | Job                                  |
| --------- | ------------- | ------------------------------------ |
| 0:00–0:15 | 1 · Cover     | Hook: trust, not features            |
| 0:15–0:55 | 2 · Problem   | Make the threat physical and urgent  |
| 0:55–1:35 | 3 · Product   | Prove it is a real payments platform |
| 1:35–2:40 | 4 · Defense   | The core: 4 tiers + human authority  |
| 2:40–3:35 | 5 · Evidence  | Numbers, then the honest ceiling     |
| 3:35–4:25 | 6 · Integrity | The agent can never move money alone |
| 4:25–5:00 | 7 · Close     | Moat, next, one-line close           |

Do not read the slides. The slides hold the numbers; you hold the argument.
If you are running late, cut the Product slide (0:55–1:35) and go straight
from the problem to the defense.

---

## Slide 1 — Cover · 0:00–0:15

**Say:**

> “Every QR payment is instant. In Algeria, the checkout is becoming a sticker
> on a wall. TrustPay is the platform that makes that sticker trustworthy —
> and this is how we secure the money.”

**Do:** Let the title land. One beat of silence before advancing.
If someone asks about the simulation later: “The money is simulated. The ledger,
the model and the audit trail are real.”

---

## Slide 2 — Problem · 0:15–0:55

**Say:**

> “Our threat model is physical. A sticker pasted over a merchant’s QR. A 4,200
> DZD code charged as 3,800. A new device draining a wallet at two in the morning.
> The money leaves in under a second. You cannot review after the fact — you have
> to decide before.”

> “Block everything and you kill good customers. Approve everything and you kill
> trust. The product is the middle.”

**Do:** Point at the three numbers once. Do not read the ten attack chips aloud;
they exist to show breadth. The line to land is “the product is the middle.”

---

## Slide 3 — Product · 0:55–1:35

**Say:**

> “Fraud only exists inside a payment flow, so we built the flow. Wallets, payment
> links, QR checkout, invoices, payouts, refunds, disputes. Web and mobile, in
> English, French and Arabic with real RTL. The fraud engine is not a notebook —
> it sits in the authorization path of a working product.”

**Do:** Point at the dashboard, then at the Arabic inset.
If asked “why build all this?”: “Because a fraud decision without a ledger, a
payer, a merchant and a dispute is a toy.”

---

## Slide 4 — Defense · 1:35–2:40 (the core)

**Say:**

> “Tier 0 is boring and fast: is the sticker the real merchant’s? Does the amount
> match the server’s, not the QR? Is this device new? It stops most abuse without
> a model. Tier 1 is CatBoost, exported to JSON and scored in-process TypeScript —
> no Python sidecar, no network hop. It returns one of four actions, chosen by
> expected loss in DZD, not by a raw score.”

> “Tier 2 and Tier 3 are agents. They read and propose. They cannot enforce.
> Above them is the only layer allowed to make an irreversible decision:
> a human.”

**Do:** Point at the two live lab cards on the right: “8 of 11 steps blocked,
then a held account takeover at score 130. These are real lab runs, not mockups.”

**If you have 20 seconds for a demo:** `/admin/lab` → an attack with the defense
off, then on. Say “undefended, the money moves; defended, it stops.” Then return
to the deck. Do not debug live.

**If someone says “but the UI says 5-tier”:** “Four tiers of automation —
Tier 0 to Tier 3 — plus the human control plane. The UI bundles the human plane
as the fifth step of the ladder.” This is the honest mapping and it matches the
product.

---

## Slide 5 — Evidence · 2:40–3:35 (the trust slide)

**Say:**

> “On the later time split: 0.966 PR-AUC, 1,247 of 1,327 frauds flagged, 136
> legitimate payments flagged. Then the number most teams hide. Strip every
> feature that descends from a scenario mutation and the model is at chance —
> 0.010. That is what our data is. We would rather tell you that than sell you
> 99%.”

> “And every control is tested twice, on and off. Undefended, the money moves and
> the ledger still balances. Defended, the payment stops and the decision is
> written to a hash-chained log.”

**Do:** Slow down on “0.010”. Pause. Do not apologize — it is a scientific
result, and it is the reason the rest of the numbers can be trusted.

---

## Slide 6 — Integrity · 3:35–4:25

**Say:**

> “Anyone can score a payment. The hard part is what happens after. Every
> movement is double-entry and reconciles. Every decision is in a hash-chained
> log. An approval is bound to the exact payload, expires, and high-risk actions
> need four eyes.”

> “The agent has exactly three allowlisted actions — request a human, assign a
> case, close a case. If the dispatcher is off, it fails closed. The model never
> sees raw card numbers or IBANs. And every kill-switch change is versioned with
> a reason, on a live feed.”

**Do:** Point at the three action cards. The sentence that matters:
“It proposes; a human approves; a separate job executes.”

---

## Slide 7 — Close · 4:25–5:00

**Say:**

> “The model will be copied. The moat is the operating record: labeled decisions,
> layered policy, human accountability. That is what a regulator, a merchant and
> a PSP actually buy. Today it is a working simulation — a real ledger, a real
> model, a real audit trail. Next is a PSP pilot and real labels.”

**Do:** Land the quote, then stop talking.

> “Anyone can score a payment. TrustPay can prove what happened, who decided,
> and why. Thank you — happy to go deeper on the model, the ledger, or the
> control plane.”

---

# The 2:00 cut

Use this if the organisers cut the slot or you only get the slides on screen.
Show **1 → 4 → 5 → 7**. Two sentences per slide.

| Time      | Slide | Line                                                                                                                                                                                                                                             |
| --------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 0:00–0:15 | 1     | “TrustPay is a DZD-first QR payments platform. The money is simulated; the ledger, the model and the audit trail are real.”                                                                                                                      |
| 0:15–0:45 | 4     | “Four tiers: deterministic guardrails, then a CatBoost model scored in-process, then two agents that can only propose. A human owns every irreversible action. 26 layers, 10 QR attacks and 9 money attacks tested with the defense on and off.” |
| 0:45–1:20 | 5     | “Held-out: 0.966 PR-AUC, 94% of fraud flagged, 136 legitimate payments flagged. Strip the scenario-derived features and the model is at chance — 0.010. We publish that, because it is the truth about simulated data.”                          |
| 1:20–1:40 | 7     | “Merchants pay 2.9% + 0.30. PSPs can buy the scoring API. The moat is the labeled decision log, not the model.”                                                                                                                                  |
| 1:40–2:00 | 7     | “Anyone can score a payment. TrustPay can prove what happened, who decided, and why.”                                                                                                                                                            |

---

# Demo runbook (only if you choose to demo)

**Before the pitch**

```powershell
bun run dev:web          # web on http://localhost:3000
bun run jobs:start       # needed only for approval execution
```

Accounts (seeded): `admin@trustpay.test` / `TrustPay123!`
The database must be migrated and seeded (`bun run db:migrate`,
`bun run seed:trustpay`).

**20-second attack lab (defense off vs on)**

1. `/admin/lab` → scroll to the scenario cards.
2. Pick **Structuring** → **Defense off** → **Run attack**.
   Verdict: attack **succeeded**; money moved.
3. Same scenario → **Defense on** → **Run attack**.
   Verdict: **stopped** by `structuring_hold`; a risk event was written.

That contrast is the whole pitch in one screen: the defense is not a slide.

**Mission Control (10 seconds)**

`/risk` → Overview: versioned kill switches, pending approvals, live feed.
Say: “Every control change needs a reason and emits an event. Nothing on this
screen sits on the payment path — it is the authority layer above it.”

**If anything fails**

- Say exactly what is true: “The demo is not running; the screenshots are from
  the running build.” Then show slide 4 or the PDF.
- Never improvise a number. The deck has the numbers.

---

# Q&A bank

**“Is the model real, or a mock?”**
A real CatBoost model trained on 400,000 simulated Algerian QR payments, 48
features, exported to a JSON tree bundle and scored in-process TypeScript. Five
seeds, walk-forward folds, bootstrap intervals. The ablation on the evidence
slide is the honest caveat.

**“0.966 PR-AUC sounds too good.”**
It is, on this data. The data is scenario-generated, so 0.966 is an optimistic
ceiling. Remove every scenario-derived column and it falls to 0.010. On real
labels we would not claim this number until we measured it again.

**“Why CatBoost?”**
Tabular fraud data, strong baseline, calibrated, fast on CPU, and exportable to
a deterministic tree bundle. In the 34-feature study it beat XGBoost and
LightGBM on test PR-AUC (0.9314 vs 0.9278/0.9248) — a small margin, and we say so.

**“How do you avoid overfitting?”**
Time-based split, model/features/thresholds frozen before the single test pass,
thresholds chosen on validation only (review at F2, block at 95% validation
precision), 5-seed refits and walk-forward folds. The test set chose nothing.

**“What about false positives?”**
136 legitimate payments on the test split: 56 blocked, 80 review-only. Two
thresholds and a cost-sensitive policy, so “review” is a queue, not a block.
Reweighted to the assumed 0.30% real prevalence, review precision is 0.7466.

**“What happens when the model is wrong?”**
Rules can only raise severity, never lower it. A review flag is a candidate, not
confirmed fraud; a human disposition or a known label confirms it. Disputes and
customer recourse exist, and the decision log records what happened.

**“Can the AI move money?”**
No. It proposes. An action needs a human approval bound to the payload hash,
with expiry and four eyes for high risk; a separate one-time job executes. Only
three actions are allowlisted. Anything else is refused, and the dispatcher is
fail-closed by default.

**“How do you know the ledger is correct?”**
Double-entry, integer minor units, holds and idempotency keys. Every currency
reconciles to zero, including after every lab attack — defended or undefended.

**“Is this production-ready?”**
No, and we do not claim it. It is a simulation with real engineering. Known
gaps: the Tier 2/3 dispatcher is a fail-closed stub, case/label stores are
migrated but not fully materialised by the queue, the checkout daily limit is
not serialized against concurrent payments, and the Python smoke gate is local,
not in CI.

**“Why Algeria and DZD?”**
Cash-heavy market, QR acceptance just starting, and a real language split. A
DZD-first product with French and Arabic RTL is not a localization afterthought;
it is the default.

**“What is the business model?”**
2.9% + 0.30 DZD per payment or invoice; fraud scoring as an API for PSPs and
marketplaces; managed review for larger merchants. The defensible asset is the
labeled, auditable decision history.

**“What is the moat?”**
Not the model. The operating record: labels, layered policy, human
accountability, and an audit trail a regulator can read.

**“What is next?”**
A PSP pilot on real rails, real labels, calibration on real prevalence, live
Tier 2/3 dispatch still behind human approval, and regulator-ready audit exports.

---

# Honesty guardrails

| Do not say                        | Say instead                                                           |
| --------------------------------- | --------------------------------------------------------------------- |
| “99% accurate”                    | “0.966 PR-AUC on a simulated held-out split”                          |
| “Bank-grade” / “production-ready” | “A working simulation with real engineering”                          |
| “Real money”                      | “Simulated money; real ledger, model and audit trail”                 |
| “The AI catches fraud”            | “The model proposes; a human decides; the ledger and audit record it” |
| “GDPR certified”                  | “Privacy controls: RBAC, retention, redaction, recourse”              |
| “We solved fraud”                 | “We built the control plane that makes fraud decisions auditable”     |

If a jury member challenges the simulated data, agree immediately, then point
at the ablation. That is the answer that wins the room: you already measured
the weakness.

---

# Numbers cheat sheet

| Fact                      | Value                                                                    |
| ------------------------- | ------------------------------------------------------------------------ |
| Dataset                   | 400,000 simulated Algerian QR payments                                   |
| Test split                | 138,841 payments · 1,327 frauds · time-based (Aug–Oct)                   |
| Served model              | CatBoost `v3_grid`, 48 features, PR-AUC **0.96608**, ROC-AUC **0.99710** |
| 5-seed                    | 0.96548 ± 0.00044                                                        |
| Fraud flagged             | **1,247 / 1,327** (94%)                                                  |
| Missed fraud              | **80** (6.0%)                                                            |
| Legitimate flagged        | **136** (56 blocked, 80 review-only)                                     |
| Review precision          | 0.9017 raw · **0.7466** reweighted to 0.30% prevalence                   |
| Event recall              | 0.8894 (362/407)                                                         |
| Strict ablation           | PR-AUC **0.01032** — near chance                                         |
| Thresholds                | review 0.102045 (F2) · block 0.297843 (95% val precision)                |
| Defense layers            | **26** — 7 QR · 10 risk · 5 detector · 4 workflow                        |
| Attack scenarios          | **10 QR** + **9 money-movement**, each run defended and undefended       |
| Tests                     | **719 passing**, 0 failures (fraud-integration state)                    |
| Fee                       | 2.9% + 0.30 DZD per payment/invoice                                      |
| Allowlisted agent actions | `request_human` · `assign_case` · `close_case`                           |
| Languages                 | EN · FR · AR (RTL)                                                       |

All figures are in [`../fraud-evaluation.json`](../fraud-evaluation.json) and
[`../FRAUD-DETECTION.md`](../FRAUD-DETECTION.md) unless noted.

---

# Pre-flight checklist

- [ ] Deck opens locally; arrows work; `F` enters fullscreen; `R` resets the timer.
- [ ] `T` starts the timer at 5:00; you can see it in the corner.
- [ ] Laptop at 100% zoom, 16:9, notifications off, second monitor mirrored.
- [ ] PDF on the desktop as a fallback.
- [ ] Repo open at `/admin/lab` and `/risk` only if you plan to demo.
- [ ] Seeded login tested **before** going on stage.
- [ ] You can say the 2:00 cut without the slides.
- [ ] You know the two numbers you will not hide: **136** false positives and
      **0.010** on the strict ablation.
