# Customer recourse: fraud report, refund and dispute

Companion to [`../PRIVACY-COMPLIANCE.md`](../PRIVACY-COMPLIANCE.md). This is the
operational procedure behind the customer-facing safety card (web:
`apps/web/src/features/settings`, mobile:
`apps/mobile/src/features/settings`).

## Where the customer starts

| Need                          | Entry point                                           | What happens                                                 |
| ----------------------------- | ----------------------------------------------------- | ------------------------------------------------------------ |
| My account may be compromised | Settings → Safety → Freeze account                    | Account banned, all sessions revoked                         |
| I was tricked / saw fraud     | Settings → Safety → Report fraud                      | Real `analyst_queue` row, case reference returned            |
| Is this receipt genuine?      | Settings → Safety → Verify a receipt                  | Invoice looked up, merchant/amount/status shown to its owner |
| I want my money back          | Settings → Safety → Dispute or refund, or `/disputes` | Dispute workflow with evidence and a merchant deadline       |
| Follow my report              | Settings → Safety → My reports                        | Status and disposition of my own reports                     |

## Procedure

1. **Contain.** The customer freezes the account (one tap) or support does it
   after verification. The freeze sets the account's banned state with reason
   `CUSTOMER_FREEZE[: note]` and deletes every session.
2. **Intake.** A fraud report is accepted only from an authenticated,
   non-banned session. The actor comes from the session - never from the body.
   Free text is redacted (cards, IBANs, CVV, passwords, tokens) before storage
   and capped at 2,000 characters.
3. **Queue.** The report inserts an `analyst_queue` row: `flagged_by =
   customer`, `decision = review`, priority 2, normalised reason codes, and
   evidence refs (`reporterUserId`, optional checkout/merchant/receipt). No
   device id or IP is copied into it. The customer gets the queue transaction id
   as reference.
4. **Triage.** An analyst (`queue:read`/`queue:decide`) reviews the masked case.
   A supervisor (`admin`/`superAdmin`) can assign or override. The disposition
   is `confirmed_fraud | legitimate | escalated`, with a separate final label.
5. **Refund / dispute.** The buyer opens a dispute against the payment; both
   parties add evidence; an administrator resolves it through the ledger so the
   reversal links to the original transaction. The fraud assessment and queue
   history are never edited to "clean up" a refund.
6. **AML/CFT.** If facts suggest laundering or terrorist financing, a
   supervisor decides on a CTRF declaration. It is kept confidential and the
   customer is not tipped off.
7. **Legal hold.** A litigation or regulator request creates a hold (scope,
   owner, expiry). Deletion pauses for those records only.
8. **Closure.** The customer is told the outcome through the normal channels;
   transient device/identifier data is purged at its window end, while decision,
   label and audit evidence stay for theirs.
9. **Unfreeze.** Only support should lift a freeze after identity checks; the
   customer cannot unban themselves from the frozen session (all sessions are
   revoked).

## Deadlines and escalation

- The dispute model computes a due date (`computeDisputeDueAt`) and the merchant
  has the configured window to answer.
- Analyst SLA for queue items is tracked with `slaDueAt` (defaults in
  `packages/services/src/risk/cases/case-model.ts`).
- A customer who disagrees with the outcome can escalate the dispute
  (`escalateDispute`) or contact support; a supervisor reviews overrides.

## What the customer never sees

Model scores, thresholds, model versions, confidence, analyst notes, another
party's identifiers, or any hint that a CTRF declaration was made.
