---
title: Risk engine, holds and account security
source: trustpay-docs
documentType: knowledge_base
language: en
authorityLevel: 1
entities: product:risk-engine, capability:risk-evaluation, capability:step-up-challenge, capability:two-factor-auth, capability:passkeys, capability:session-management, capability:kyc, workflow:risk-challenge, concept:risk-decision, concept:challenge-otp, entity:risk-event, role:admin
---

# Risk engine, holds and account security

## Risk decisions

Every transfer, checkout and payout is evaluated by the risk engine. The
decision precedence is:

1. block
2. hold
3. challenge
4. allow

A score is the sum of the contributions of the rules that fired, and rule
priority breaks ties. A block stops the payment, a hold freezes the funds for
admin review, a challenge asks for a one-time code, and allow lets it through.

## Rule types and default thresholds

Rule types are velocity, amount_threshold, new_recipient, blacklist, structuring,
device_mismatch, refund_velocity and login_anomaly. The seeded defaults include:

- Blacklist entries are blocked.
- Repeated failed logins lock the account after 10 failures in 60 minutes.
- Structuring: 5 payments between 900 and 999.99 in 60 minutes are held.
- Velocity: more than 10 payments in 10 minutes are held.
- A new recipient with 500 or more is held.
- 5 refunds in 60 minutes are held.
- A device mismatch challenges the payment.
- A payment of 2000 or more challenges the payment.

## Challenges

A challenge sends a one-time code. The challenge is pending, consumed, expired
or locked; the code allows at most 5 attempts. After you pass it, the original
operation resumes, whether that was a ledger posting, a hold release or a
payment.

## Holds and fraud review

When a payment is held, funds are frozen until an admin reviews it at
`/admin/fraud`. Admins decide allow, block or dismiss and must write a note that
is recorded in the audit log.

## Blacklists

Admins can blacklist a user, email, device or IP. A blacklisted subject gets a
block decision.

## Account security

Security settings include:

- Two-factor authentication with TOTP, trusted devices for 30 days, and
  single-use backup codes.
- Passkeys (WebAuthn) that can be registered, renamed and deleted.
- A list of active sessions that can be revoked; changing your password revokes
  the other sessions.
- KYC statuses not_submitted, pending, verified or rejected. Verified means
  level basic.

## Account lock

Admins can lock (ban) or unlock an account. A banned user loses their API actors
and cannot open admin routes. Admins cannot remove their own admin role, demote
the last admin, or change their own ban state.
