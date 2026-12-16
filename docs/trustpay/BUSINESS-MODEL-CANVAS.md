# TrustPay — Business Model Canvas (C1: Instant QR Payment Fraud Detection)

> One-page canvas + a 5-minute talk track, grounded in this repository.
> TrustPay is a simulation: no real money, no real banks, no real revenue yet.
> The canvas describes the product and its intended business, not claimed traction.

## Framing (one sentence)

**TrustPay is a DZD-first QR payments platform for Algeria, and C1 is its trust
layer: instant, explainable fraud decisions that let good payments through and
put the risky ones in front of a human.**

## The canvas

| Block                      | Content                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Customer Segments**      | • Algerian merchants and QR acceptors: retail, cafés, services, e-commerce<br>• Wallet users (payers) who need a safe, low-friction QR checkout<br>• PSPs, fintechs and marketplaces that need fraud scoring as an API<br>• Internal users: fraud analysts, supervisors, auditors, admins (console + Mission Control)                                                                                                                                                                                                                                          |
| **Value Propositions**     | • Instant, explainable QR decisions: `approve / review / block` with analyst-readable reason codes<br>• Less friction for good customers: two thresholds + amount-aware actions (challenge, hold, review, block) instead of blunt blocking<br>• Audit-ready by design: analyst queue, dispositions, append-only hash-chained decision log<br>• Layered defense (Tier 0 → 3 + human control plane) that scales from one payment to a portfolio sweep<br>• The wider product: DZD-first wallet + merchant toolkit (links, invoices, payouts, disputes), EN/FR/AR |
| **Channels**               | • Web app and mobile app (customer, merchant, admin)<br>• Admin console `/admin/fraud` and Mission Control `/risk`<br>• Typed oRPC API, API keys and webhooks for developers/PSPs<br>• QR at the point of sale; direct and partner sales; in-product TrustPay Guide agent                                                                                                                                                                                                                                                                                      |
| **Customer Relationships** | • Self-serve onboarding for merchants and developers<br>• Managed risk operations for larger merchants/PSPs: SLA, analyst review, escalations<br>• Human-in-the-loop review with four-eyes approvals for high-risk actions<br>• Support, disputes and customer recourse; transparent reason codes                                                                                                                                                                                                                                                              |
| **Revenue Streams**        | • Merchant payment fee: default 290 bps + 30 minor units (2.9% + 0.30) per payment/invoice<br>• Fraud-scoring subscription or per-transaction fee for PSPs and marketplaces<br>• Payout/settlement fees; premium managed review and dispute handling<br>• Current state: simulation only → no real revenue yet; these are the modeled streams                                                                                                                                                                                                                  |
| **Key Resources**          | • CatBoost QR-fraud model, calibration, thresholds and 48-feature pipeline (in-process TS runtime)<br>• Risk stack: rules, velocity/trust signals, queue, cases, labels, drift monitoring, decision chain<br>• Tiered control plane and the 26-layer attribution catalog<br>• Payments platform: ledger, wallet, merchant tools, checkout, disputes, developer API<br>• Data: simulated Algerian QR dataset, evaluation reports, model artifacts on Hugging Face<br>• People: ML/risk engineers, analysts, auditors, support                                   |
| **Key Activities**         | • Train and evaluate models on time-split data (PR-AUC, precision/recall); tune thresholds on validation only<br>• Maintain rules and policies, monitor drift, retrain, run champion/challenger<br>• Operate the analyst queue: claim, review, disposition, escalate, override<br>• Run payments, merchant onboarding, payouts, disputes, statements<br>• Privacy, retention, RBAC and audit compliance                                                                                                                                                        |
| **Key Partnerships**       | • Merchants and QR acquirers<br>• Banks/settlement partners (simulated today) and PSPs<br>• Device/IP/telecom signal providers; cloud and database hosting<br>• Hugging Face (model artifact hosting); data and labeling partners<br>• Regulators, auditors, security/compliance advisors                                                                                                                                                                                                                                                                      |
| **Cost Structure**         | • People: ML/risk engineers, analysts, support, compliance<br>• Compute: model training, in-process inference, Postgres, hosting<br>• Data collection/labeling and evaluation<br>• Security, privacy, audit and certifications<br>• Merchant acquisition and support; dispute/chargeback operations<br>• Friction costs: step-up challenges, holds, false blocks and churn                                                                                                                                                                                     |

## The tier story in one breath

| Tier                         | What it does                                                                                                 | May mutate?         |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------ | ------------------- |
| **Tier 0**                   | Deterministic guardrails: QR integrity, device integrity, velocity, limits, rules, fail-safe                 | Yes (guardrails)    |
| **Tier 1**                   | CatBoost scoring + calibration + cost-sensitive policy → `approve / review / block`; queue and case creation | Yes (decision)      |
| **Tier 2**                   | One case investigation agent: reads evidence, proposes actions                                               | **Propose only**    |
| **Tier 3**                   | Population/portfolio sweep: nightly queue hygiene, weekly entity links                                       | **Propose only**    |
| **Control plane** ("Tier 4") | Human authority: approve, deny, revoke, kill switch, Mission Control                                         | Approve/deny/revoke |

26 layers: **7 QR + 10 risk + 5 detector + 4 workflow**.

## Evidence slide (honest numbers)

Held-out test split, time-based (Aug–Oct), 138,841 rows / 1,327 fraud rows:

- PR-AUC **0.96608**, ROC-AUC **0.99710** (5-seed PR-AUC 0.96548 ± 0.00044).
- Fraud flagged review or block: **1,247 / 1,327**; missed fraud: **80 (6.0%)**.
- Legitimate payments incorrectly flagged: **136** (56 blocked, 80 review-only).
- Precision at review **0.9017**; reweighted to assumed real prevalence **0.7466**.
- Event-level fraud recall **0.8894** (362/407 events).

**Say this out loud:** the data is simulated and scenario-generated, so PR-AUC is
an optimistic ceiling. The strict provenance ablation is near chance
(PR-AUC 0.01032) once every scenario-touched column is removed. A review flag is a
**candidate**, not confirmed fraud; confirmed fraud only comes from a human
disposition or a known test label.

## 5-minute talk track

| Time      | Say                                                                                                                                                                                                                                               |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0:00–0:30 | **Problem.** QR payments are instant and hard to reverse. Fraud must be caught before the money moves, without annoying legitimate customers.                                                                                                     |
| 0:30–1:10 | **Solution.** Every payment gets one of three decisions: approve, review, block. Each decision carries plain-language reasons, and review cases go to an analyst queue.                                                                           |
| 1:10–2:00 | **How deep it is.** Tier 0 deterministic guardrails, Tier 1 ML + policy, Tier 2 case agent, Tier 3 portfolio sweep, and a human control plane that approves or revokes actions. 26 layers across QR, risk, detectors and workflow.                |
| 2:00–2:50 | **Evidence.** On the later time split: 0.966 PR-AUC, 1,247 of 1,327 frauds flagged, 136 legitimate payments flagged. The hard case: a small-payment burst from a new device. Then the honest caveat about simulated data and the strict ablation. |
| 2:50–3:40 | **Business model.** Merchants pay a fee (default 2.9% + 0.30); PSPs could buy fraud scoring as an API; the console is the operational surface. Channels are web, mobile and the typed API.                                                        |
| 3:40–4:30 | **Economics and moat.** Costs are people, compute, data and analyst operations. The moat is the labeled decision log, the layered policy, and the audit trail, not just the model.                                                                |
| 4:30–5:00 | **Close.** Today it is a working simulation with real engineering behind it; next is a real PSP pilot, real labels, and calibration on real prevalence.                                                                                           |
