# Judge Q&A drill — C1

> Companion to [`PITCH-SCRIPT.md`](./PITCH-SCRIPT.md). That file is the script.
> This file is the **drill**: the questions that decide the room, the spoken
> answer, and the trap in each one.
>
> Rule for every answer here: **verdict → number → caveat → stop.** Twenty
> seconds. Then silence. Silence is not a mistake; it is the invitation for the
> next question.

---

## 0. The only method you need

### If you know the answer

Say the verdict first, then the number, then the caveat. Not the other way
around. Judges remember the first sentence, not the third.

> "No, the model can't move money. Three allowlisted actions, human approval
> bound to the payload hash. If the dispatcher is off, it fails closed."

### If you don't know

Do not invent. Do not apologize for ten seconds. Use this exact shape:

> "We didn't measure that. What we did measure is **X**. If I had the data,
> I'd measure it by **Y**."

That is a complete, strong answer. It says: I know my own system, I know its
edges, and I know how to close the gap. Judges score that higher than a guess.

### If the question is unfair or based on a wrong premise

Correct the premise once, calmly, then answer the real question.

> "That's recall, not accuracy — 94% of frauds flagged. Accuracy would be a bad
> metric here: at 0.9% fraud, approving everything is 99.1% accurate."

### Never say

| Don't say                        | Say instead                                                             |
| -------------------------------- | ----------------------------------------------------------------------- |
| "99% accurate"                   | "0.966 PR-AUC on a simulated held-out split"                            |
| "94% accuracy"                   | "94% recall — 1,247 of 1,327 frauds flagged"                            |
| "Production-ready"               | "A working simulation with production-shaped engineering"               |
| "Real money"                     | "Simulated money; real ledger, model and audit trail"                   |
| "The AI catches fraud"           | "The model proposes; a human decides; the log records it"               |
| "We solved fraud"                | "We built the control plane that makes fraud decisions auditable"       |
| "0.57 is our no-scenario result" | "0.57 is a partial ablation and is optimistic. The honest one is 0.010" |

### The one sentence to remember

> **"A review flag is a candidate, not a conviction."**

If you forget everything else on stage, say that. It is the thesis of the whole
brief, and it is true.

---

## 1. The six questions that decide the room

These are the ones that will be asked. Prepare these six before anything else.

### 1.1 "Your ablation says 0.010. That means your model is at chance. So what did you actually build?"

> "That's the right question, and it's the number we put on the slide ourselves.
> Our data is generated: fraud was created by mutating a scenario, and the
> features record that mutation. So the model learns the generator, not fraud.
> We proved it — remove every feature that descends from a scenario change and
> PR-AUC falls from 0.966 to 0.010, which is chance. That means 0.966 is an
> engineering check, not a performance claim. It proves the pipeline is correct
> and reproducible. It cannot tell you how we'd do on real payments, and we
> don't pretend it does."

**If pushed — "then why build the model at all?"**

> "Because the model is the replaceable part. The evaluation protocol, the cost
> policy, the queue and the audit trail are the parts that transfer. The brief
> asks for a supervised model plus rules. We built both, and then we measured
> honestly which part was doing the work."

**Trap:** do not get defensive, and do not retreat to 0.966. Agree first. The
agreement is what makes the rest credible.

### 1.2 "0.966 on synthetic data proves nothing about real fraud."

> "You're right that it proves nothing about real fraud. What it does prove is
> that the whole chain works: the 48 features built in TypeScript match the
> Python training vector bit-for-bit, and the exported model reproduces
> CatBoost's own predictions to nine decimals on twenty golden rows. That's a
> real engineering result. The performance number is not."

**Trap:** don't list all the features. Say "bit-for-bit" and "nine decimals".
Those two phrases do the work.

### 1.3 "136 false positives. Would you block a real customer?"

> "136 legitimate payments out of 138,841 — 56 blocked, 80 sent to review.
> That's at a 0.92% fraud rate. Real prevalence is closer to 0.3%, and precision
> falls with prevalence: review precision goes from 0.90 to 0.75. So at real
> prevalence, about one in four review flags is a legitimate customer. That's
> why review is a queue and not a block. For block, reweighted precision is
> 0.88 — I wouldn't switch that on at scale without real labels."

**Trap:** the number they will remember is "one in four". Own it. It is better
than letting them compute it.

### 1.4 "Your review queue is 94 rows. That's not a queue."

> "The queue isn't 94. Every non-approve enters it — 1,383 items on the test
> split, and 1,233 of those are blocks with a two-hour SLA. The 94 is the review
> band: the cases the model refuses to block and sends to a human instead. That
> band is narrow because this synthetic distribution is very separated. On real
> data it widens, and you recalibrate the thresholds to prevalence."

**Trap:** if you answer "yes, 94", you lose. The number is right but the label
is wrong. Correct it once, then explain why narrow is a property of the data.

### 1.5 "You miss 6% of fraud. Who eats that loss?"

> "80 of 1,327 fraud rows were approved. At event level, recall is 0.889 — about
> 11% of fraud events had at least one row we missed. Those are low-and-slow
> cases with no device or velocity signal, which are the expensive ones. We
> chose that trade: review is F2-optimal, so it leans toward recall, and block
> is precision-first because a block is irreversible."

**Trap:** don't promise to catch them next time. Say what the loss is and why
the trade was made.

### 1.6 "Is any of this real, or is it a demo?"

> "The money is simulated. The engineering is not. Real: the ledger, the model,
> the thresholds, the queue, the hash-chained log, the API, the UI, 719 tests.
> Simulated: the 400,000 payments, the fraud labels, and the seeded analyst
> dispositions — those are labelled SIM and excluded from every human metric."

**Trap:** this is the question where honesty is the whole score. Never say
"real" without "simulated money". Never say "demo" without listing what is real.

---

## 2. Model and evaluation

**"Why CatBoost?"**

> "Tabular data with a lot of categorical fields — channel, wilaya, sector,
> device OS. CatBoost handles those natively and calibrates well. We benchmarked
> it against XGBoost and LightGBM on the same features: 0.9314 versus 0.9278 and
> 0.9248 test PR-AUC. The margin is small, and we say so. The decisive reason is
> deployability: 438 kilobytes of JSON, scored in-process in TypeScript in about
> 0.03 milliseconds. No Python sidecar, no network hop."

**"Why not just use a threshold of 0.5?"**

> "0.5 is arbitrary. On our model it would block customers we don't need to
> block. The threshold is a business decision, not a model decision. Review is
> the F2 optimum on validation — recall weighted twice as heavily as precision,
> because a missed fraud costs the full amount. Block is the smallest validation
> threshold with 95% precision, because a block is disruptive and hard to
> reverse."

**"Why PR-AUC and not accuracy or ROC?"**

> "Fraud is under one percent of rows. Accuracy is meaningless — approving
> everything is 99.1% accurate. ROC stays flattering when negatives dominate. PR
> punishes false positives directly. We report PR and ROC, but we tune on PR,
> because that's the curve that reflects the queue an analyst has to work."

**"Did you touch the test set?"**

> "No. Test is August to October, strictly after training. Features,
> hyperparameters, the model version and both thresholds were frozen before the
> single test pass. Thresholds come from validation only. There is one honest
> wrinkle: isotonic calibration won on validation but lost on test, and we kept
> it and reported it rather than switching — switching would have used test
> labels."

**"How do you handle class imbalance?"**

> "The dataset is 0.92% fraud, about three times the assumed real rate of 0.3%,
> because you need enough positives to train and evaluate. We did not rebalance
> the training set — `scale_pos_weight` is 1.0 — we tuned thresholds instead.
> And we report both raw and prevalence-reweighted precision. The reweighted
> number is the one that matters for production."

**"What's the latency? Can it run at payment volume?"**

> "The model is about 0.03 milliseconds per score on this laptop — it's a tree
> walk in TypeScript. The 250-millisecond p99 budget covers the whole path: rule
> load, velocity and trust lookups, database. If it exceeds the budget we
> degrade deliberately: rules-only, or fail-closed with an amount cap. We never
> fail open."

**"How do you handle drift?"**

> "We snapshot feature drift daily at 03:15 UTC and raise one alert per breached
> signal. There's a champion/challenger registry, shadow scoring, and a
> decision-input hash chain. What isn't wired is automatic promotion and
> automatic retraining — those are admin actions and library functions, not a
> scheduled job. I'd rather say that than overclaim."

**"Why not an LLM?"**

> "Three reasons. It's non-deterministic, so I can't give you a calibrated
> number to put a threshold on. It costs orders of magnitude more per call. And
> it doesn't fit a 250-millisecond authorization budget. We do use agents — Tier
> 2 and 3 — but they only propose. They never decide."

**"New merchant, no history. How do you score?"**

> "A new merchant has no history, so merchant-frequency features are weak. The
> model falls back on amount, channel, device and payer behavior, and the rules
> still catch the new-device patterns. Cold start is a real limitation. It is
> one reason the human queue exists."

**"The fraudster learns your rules and adapts."**

> "A static model loses to an adaptive adversary, so the design isn't static.
> Velocity features are backward-looking, so splitting payments still shows up
> as a burst. Rules can only raise severity, never lower it. And every block is
> reviewed, so dispositions become labels — that's the loop that eventually
> catches what the model missed. It's slow, and it's the only honest answer."

**"What's in the 48 features? Any leakage?"**

> "Channel, amount, merchant sector and wilaya, payer home wilaya, IP mismatch,
> device age and OS, hour and calendar, failed PINs, and backward-only one-hour
> velocity. Identifiers, timestamps, scenario labels and anything label-derived
> are excluded. Velocities only look backward, so no future information enters
> the vector."

**"Five seeds, confidence intervals — why bother?"**

> "Because one number from one seed is a coin flip. PR-AUC is 0.966 with a
> bootstrap interval of 0.957 to 0.974, and the five-seed mean is 0.9655 plus or
> minus 0.0004. That tells you the result is stable across seeds. It does not
> tell you it's true on real data — that's what the ablation is for."

---

## 3. Product and operations

**"What does the analyst actually see?"**

> "Reason codes with concrete values, not just labels — 'new device, 0 days old'
> rather than 'device risk'. The amount and its band. Both thresholds next to
> the explanation, so the analyst sees where the score sits. The expected loss
> breakdown in DZD. And identifiers are one-way hashed — the console is a
> supervisor projection, never raw payer data."

**"Show me the disposition flow."**

> "Pending, claim, in review, disposition. Three dispositions: confirmed fraud,
> legitimate, escalated. Each one appends to a hash-chained log with actor,
> server time, and the previous hash. Rows are never updated or deleted. A
> supervisor can override, and that's logged too."

**"Are the dispositions real?"**

> "The seeded ones are simulated, and they're labelled SIM and excluded from
> every human metric. A disposition only counts as human when an analyst records
> it. That separation is enforced in `getFraudMetrics`, not just in the UI."

**"How do you prevent alert fatigue?"**

> "Priority and SLA per action: block two hours, hold four, challenge twelve,
> review twenty-four. One open queue row per payment — a re-score updates it
> instead of stacking a duplicate. Cases can be grouped and escalated. And the
> metrics separate flagged from confirmed, so the queue isn't judged by volume."

**"Can the AI move money?"**

> "No. Three allowlisted actions: request a human, assign a case, close a case.
> An action needs a human approval bound to the payload hash, it expires, and
> high-risk actions need four eyes. A separate one-time job executes. If the
> dispatcher is off, it fails closed."

**"What happens when you're wrong and block a legitimate customer?"**

> "A review flag is a candidate, not a conviction — that's the sentence I'd want
> you to take away. A legitimate disposition records the false alarm, and the
> customer isn't blocked. Disputes and recourse exist. And the decision log
> records what happened, who decided, and why, in a chain we can verify."

**"Why build a whole payments app for a fraud task?"**

> "Because a fraud decision without a ledger, a payer, a merchant and a dispute
> is a toy. The decision has to sit inside an authorization path, and the path
> has to have money in it. That's why we built the flow — not because we wanted
> a payments app."

**"Why three outputs and not a risk score?"**

> "The brief asks for three. Operationally they map to three costs: approve is
> free, review costs about 250 DZD of analyst time, block costs about 500 DZD
> plus churn. A score doesn't tell you which cost you're choosing. The decision
> does."

---

## 4. Business, market, regulation

**"Why Algeria and DZD?"**

> "Cash-heavy market, QR acceptance just starting, and a real three-language
> split. DZD-first with French and Arabic RTL isn't localization after the fact
> — it's the default. The fraud patterns are also specific: small-ticket bursts,
> merchant collusion, sticker swaps. A model trained on card data wouldn't see
> them."

**"Who pays?"**

> "2.9% plus 0.30 DZD per payment or invoice. Fraud scoring as an API for PSPs
> and marketplaces. Managed review for larger merchants. The realistic first
> buyer is a PSP, not a merchant — their real cost isn't only fraud loss, it's
> analyst headcount and regulator questions."

**"What's the moat?"**

> "Not the model. The model will be copied. The moat is the operating record:
> labelled decisions, layered policy, human accountability, and an audit trail a
> regulator can read. That's what a PSP actually buys."

**"How do you compete with Stripe Radar or Adyen?"**

> "We don't compete on model quality. They have years of real labels and a card
> network behind them. We compete on fit: DZD, QR, French and Arabic, and a
> decision log a local regulator can inspect. In a market where those don't
> exist yet, fit is enough to start."

**"What about Law 18-07 / GDPR?"**

> "Algeria's 18-07 is the local data-protection law, close in shape to GDPR. We
> built the controls: RBAC, retention with legal holds, one-way redaction of
> identifiers, customer recourse. We are not certified and we don't claim to be.
> The point is that the controls exist in the code, not in a policy PDF."

**"What's the biggest weakness?"**

> "The data. Everything downstream is real; the labels aren't. So the first
> thing I'd do in a pilot is not retrain — it's instrument the disposition loop
> and measure precision at true prevalence. You can't improve what you can't
> label."

**"If I gave you 10,000 real labelled transactions tomorrow?"**

> "I wouldn't train on them. Ten thousand with maybe thirty frauds is too few to
> fit 48 features — you'd overfit in a week. I'd freeze the model, use them as a
> prevalence and backtest set, and measure precision and recall at the real base
> rate. Then I'd start the label loop and retrain at event level, not row level."

**"What did you learn?"**

> "That a good number can be a lie and a bad number can be the truth. 0.966 is
> the good number and it means less than 0.010."

---

## 5. The question you are most afraid of

### "What did you build, and what did AI build?"

Do not dodge this one. Everybody in the room knows how hackathons work now.
Dodging costs more than the truth.

> "We used AI heavily to implement. The repo is large and I won't pretend
> otherwise. The decisions are ours: four tiers, two thresholds chosen on
> validation, costs in DZD, the ablation, and the choice to publish it. If you
> want to test that, open `policy.ts` — that's where the decision is made — and
> ask me why any line is there."

Then be able to do exactly that. **Know these three files cold:**

| File                                                   | What you must be able to explain                                                                           |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| `packages/services/src/risk/fraud/policy.ts`           | The two thresholds, the rule precedences ("rules only raise severity"), the reason codes, the amount bands |
| `packages/services/src/risk/fraud/catboost-runtime.ts` | How a tree is walked, why the export is deterministic, why serving matches training                        |
| `packages/services/src/risk/fraud-service.ts`          | Score → assess → queue if not approve → disposition → append to hash chain                                 |

Read those three before you sleep. Not the other 700 files.

**If asked to change something live:**

> "I'd rather not edit on stage. Tell me the change and I'll tell you exactly
> where it goes and what it breaks."

That is a better answer than a failed live edit.

---

## 6. Brief → evidence map

When a judge asks "did you do X?", don't describe it. **Point at it and give the
number.**

| Brief requirement                                      | Where it lives                                              | The number                             |
| ------------------------------------------------------ | ----------------------------------------------------------- | -------------------------------------- |
| Accept amount, merchant, payer, time, device, location | `/admin/fraud` → Scorer tab; `payments.risk.scoreQrPayment` | 48-feature vector                      |
| Three decisions                                        | `fraud/policy.ts`                                           | approve / review / block               |
| Analyst-language reasons                               | `fraud-explain/`, reason codes in the UI                    | 12 codes, with values                  |
| Analyst queue + disposition + log                      | Queue tab; `analyst_queue`, `analyst_decisions`             | 3 dispositions, SHA-256 chain          |
| Detection vs false alarms, separately                  | Metrics tab; `getFraudMetrics`                              | flagged ≠ confirmed ≠ SIM              |
| Model + transparent rules                              | CatBoost + rules in `policy.ts`                             | rules only raise severity              |
| Two thresholds                                         | `FRAUD_THRESHOLDS`                                          | 0.102045 / 0.297843                    |
| Precision, recall, PR curve                            | `fraud-evaluation.json`                                     | PR-AUC 0.966, CI 0.957–0.974           |
| Missed fraud vs false alarms                           | Evidence slide; metrics tab                                 | 80 missed / 136 flagged                |
| Time split, no future info                             | Protocol section                                            | Aug–Oct test, thresholds on validation |
| Hard case: small burst, new device                     | Scorer preset + measured slice                              | 549/555 fraud vs 2/486 legit           |
| Review flag ≠ confirmed fraud                          | Disposition model + metrics                                 | SIM excluded from human metrics        |

---

## 7. Delivery

### Memorize seven anchors, not the script

One sentence per slide. If you can say these seven, you can give the pitch with
no slides at all.

1. "Every QR payment is instant. TrustPay makes that instant trustworthy."
2. "A sticker over a QR. The money leaves in under a second. You have to decide before."
3. "Fraud only exists inside a payment flow, so we built the flow."
4. "Boring rules first, then a model, then agents that can only propose. A human owns every irreversible decision."
5. "0.966 on the later split. 0.010 when we remove the scenario signal. We publish both."
6. "It proposes. A human approves. A separate job executes."
7. "Anyone can score a payment. TrustPay can prove what happened, who decided, and why."

### Pace

- 5:00 is about 700 words at a calm pace. You will want to go faster. Don't.
- **One number per slide.** The slide holds the rest. Say the one that matters.
- After every number, one sentence of meaning. Then stop. Never leave a number
  hanging.
- The 0.010 gets a two-second pause before and after. Do not apologize for it.
  It is a result, not a confession.

### Body

- Stand still on the key line. Movement on a number reads as uncertainty.
- Drop your volume slightly on "a review flag is a candidate, not a
  conviction." People lean in.
- If you lose your place, say the anchor for the slide. Never say "sorry, where
  was I."

### If you blank

> "Let me put the number on the table first."

That buys three seconds and sounds deliberate.

### If the demo breaks

> "The demo isn't running; the screenshots are from the running build."

Then go to slide 4. Never debug live. Never improvise a number.

### If you are running late

Cut the Product slide. Go Problem → Defense → Evidence → Close. The product is
the least contestable part; the defense and the evidence are the pitch.

---

## 8. Thirty-minute rehearsal protocol

Three days is enough. Do this with a friend reading the questions.

**Day 1 — anchors only (20 min)**
Say the seven anchors with no slides, recorded on your phone. Watch it once.
Fix only two things: speed and filler words ("so", "like", "basically").
Do not fix content yet.

**Day 2 — the six kill questions (30 min)**
Section 1 only. Twenty seconds per answer, out loud, recorded. After each one,
listen for the caveat. If you didn't say one, redo the answer. The caveat is the
credibility.

**Day 3 — full run plus hostile round (30 min)**
Full 5:00 with a timer. Then ten random questions from sections 2–5, with the
friend interrupting mid-answer. The interruption is the training: it teaches you
to stop, listen, and answer the new question instead of finishing the old one.

### Drill questions for your partner to read

Read them cold, in any order, and interrupt after the first sentence.

1. Your ablation is at chance. Why should we believe anything?
2. 0.966 on synthetic data — is that a real result?
3. How many legitimate customers did you block?
4. Your review queue is 94 rows. That's not a queue.
5. You miss 6% of fraud. Who pays for that?
6. Is any of this real?
7. Did you use the test set to pick the thresholds?
8. Why not just use rules?
9. Why not an LLM?
10. What happens when a fraudster adapts?
11. Can the agent move money?
12. Are the analyst dispositions real, or simulated?
13. What did AI build, and what did you build?
14. What's the biggest weakness in this project?
15. If I gave you real data tomorrow, what would you do first?
16. Why Algeria?
17. Who pays, and how much?
18. What would you need to ship this for real?

---

## 9. Numbers you must not quote

Some numbers in the repo are real but wrong for the stage. Do not say them.

| Number                  | Why not                                                                                               |
| ----------------------- | ----------------------------------------------------------------------------------------------------- |
| **0.57163**             | Partial ablation. It keeps scenario-mutated raw fields. Optimistic, not the honest no-scenario result |
| **0.92282**             | Historical walk-forward, older 34-feature pipeline. Not the served model                              |
| **99%** anything        | There is no 99% number. Do not round up into one                                                      |
| **"94% accuracy"**      | It is recall, not accuracy                                                                            |
| **"0.966 accuracy"**    | It is PR-AUC, not accuracy                                                                            |
| **"0 false positives"** | There are 136. Say 136                                                                                |

If a judge quotes one of these at you, correct it politely. Correcting your own
numbers upward in precision is the strongest move available to you.

---

## 10. Pre-stage card

Write this on a card. Nothing else.

```
VERDICT → NUMBER → CAVEAT → STOP

0.966 pipeline    0.010 honest    136 false alarms
1,247 / 1,327 caught             80 missed
94 review band · 1,383 queued · SHA-256 log

"A review flag is a candidate, not a conviction."
```
