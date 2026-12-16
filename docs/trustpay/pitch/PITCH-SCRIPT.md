# TrustPay — 2:00 pitch script

> Companion to [`trustpay-pitch.pptx`](./trustpay-pitch.pptx) (6 slides, 16:9).
> The long version is in [`PITCH-SCRIPT-FULL.md`](./PITCH-SCRIPT-FULL.md)
> with the 9-slide deck in `trustpay-pitch-full.pptx`.

## Run of show

| Time | Slide | Job |
| --- | --- | --- |
| 0:00–0:10 | 1 · Cover | Hook |
| 0:10–0:30 | 2 · Problem | Make the threat physical |
| 0:30–1:05 | 3 · Defense | The core: four tiers + human |
| 1:05–1:35 | 4 · Evidence | Numbers, then the honest ceiling |
| 1:35–1:50 | 5 · Model on/off | The green chart: with and without |
| 1:50–2:00 | 6 · Close | Moat + next |

---

## Slide 1 — Cover · 0:00–0:10

> “Every QR payment is instant. In Algeria, the checkout is becoming a sticker on a wall. TrustPay makes that sticker trustworthy.”

## Slide 2 — Problem · 0:10–0:30

> “Our threat model is physical. A swapped sticker. A 4,200 DZD charge rewritten as 3,800. A stolen device at 2 a.m. The money leaves in under a second, and there is no undo.”
>
> “Block everything and you lose customers. Approve everything and you lose trust. The product is the middle.”

## Slide 3 — Defense · 0:30–1:05

> “So we defend in four tiers. Tier 0 is deterministic: QR integrity, the amount bound server-side, velocity, limits. It can stop a payment alone. Tier 1 is the model plus a cost-sensitive policy: allow, challenge, hold or block.”
>
> “Tier 2 and Tier 3 are agents. They read and propose. They cannot enforce. The only layer that can make an irreversible decision is a human: hash-bound approval, four eyes on high risk, expiring.”

## Slide 4 — Evidence · 1:05–1:35

> “On the held-out split: 0.966 PR-AUC, 94% of frauds flagged, 136 good payments flagged, 6% missed.”
>
> “And the honest part: the data is simulated. Remove scenario-derived features and PR-AUC drops to 0.010. We publish that. Every defense is tested twice, with it on and off.”

## Slide 5 — Model on/off · 1:35–1:50

> “Same split, same thresholds, the same model minus every feature derived from a scenario mutation: 0.010. That is also what guessing looks like. We publish both.”

## Slide 6 — Close · 1:50–2:00

> “The model will be copied. The moat is the record: what happened, who decided, and why. Next is a PSP pilot and real labels. Thank you.”

---

## The 1:00 cut

Skip the tier detail on slide 3:

> “Four tiers: deterministic rules, then the model, then agents that only propose, and a human who owns every irreversible move.”

Then go straight to the numbers on slide 4.

---

## Q&A one-liners

- **Can the AI move money?** No. It has three allowlisted actions: request a human, assign a case, close a case. A separate job executes after human approval.
- **Is the data real?** No, it is simulated. The ledger, the model and the audit trail are real.
- **Why 0.010?** Strict provenance ablation: every feature derived from a scenario mutation is removed. It is near chance, and it is published.
- **What is the moat?** The labeled, auditable decision record, not the model.
- **Why four tiers and not one model?** Cheap checks first, the model only when needed, agents that cannot act, and a human authority above them.
- **What about false blocks?** 136 legitimate payments flagged: 56 blocked, 80 review-only.
- **How is the agent controlled?** Payload-bound approval, expiry, four-eyes, versioned kill switches, hash-chained audit.
- **What is next?** A PSP pilot, real labels, then live Tier 2/3 dispatch behind human approval.
