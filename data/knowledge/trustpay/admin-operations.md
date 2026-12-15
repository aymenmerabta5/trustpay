---
title: Admin operations, fraud desk and attack lab
source: trustpay-docs
documentType: knowledge_base
language: en
authorityLevel: 1
entities: product:admin-console, product:attack-lab, capability:fraud-review, capability:audit-log, capability:notifications, role:admin, entity:risk-event, entity:notification
---

# Admin operations, fraud desk and attack lab

Admin routes live under `/admin` and redirect non-admins and banned users.

## Fraud queue

`/admin/fraud` lists held, challenged and blocked risk events. An admin reviews
each one and chooses allow, block or dismiss, with a required note. The note and
the decision are written to the audit log.

## User management

Admins can list users, change roles, lock or unlock accounts, and create users.
Admins cannot remove their own admin role, demote the last admin, or change
their own ban state.

## Metrics and insights

The admin overview shows active users, wallets, payment volume, fees, open
disputes and held risk events over a window of 7 to 90 days.

## Audit log

Administrative and security-sensitive actions are recorded in the audit log:
risk decisions, role changes, ban changes, dispute resolutions and ledger
postings.

## Attack lab

`/admin/lab` runs a catalog of scenarios: a baseline plus nine attacks such as
card testing, account takeover, phishing payout, structuring, velocity fraud,
refund abuse, chargeback abuse, merchant collusion and credential stuffing. The
lab uses dedicated personas and wallets in DZD with known reset balances. A run
reports whether the attack was stopped or succeeded, how much was drained, the
stopping rule, and a defense-off versus defense-on comparison. Each scenario
can toggle its defense and the challenge/hold thresholds.

Use the lab to see why a rule exists: run a scenario with defenses off, then
again with them on, and compare the verdict.

## Notifications

Notifications appear in the in-app inbox with a kind, title, body, link and read
state. Device push tokens are write-only and registered per platform (web, iOS
or Android).
