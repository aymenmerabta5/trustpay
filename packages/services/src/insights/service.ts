import "server-only";

import { and, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import {
  auditLogs,
  checkoutSessions,
  db as defaultDb,
  disputes,
  ledgerTransactions,
  riskEvents,
  transfers,
  users,
  wallets,
} from "@repo/database";
import type {
  AdminMetrics,
  AdminMetricsInput,
  AdminOverview,
  AdminOverviewInput,
  InsightsActor,
  InsightsAuditEntry,
  InsightsCurrencyBook,
  InsightsDailyPoint,
  InsightsDisputeMix,
  InsightsRiskEvent,
  InsightsRiskMix,
  InsightsRiskRule,
  InsightsSystemWallet,
} from "./contracts";
import { InsightsError, isInsightsError } from "./errors";

type Database = typeof defaultDb;

const MIN_DAYS = 7;
const MAX_DAYS = 90;
const DAY_MS = 86_400_000;
const FRAUD_DECISIONS = ["challenge", "hold", "block"] as const;

export interface InsightsServiceDependencies {
  database?: Database;
  now?: () => Date;
}

export interface InsightsService {
  getMetrics(actor: InsightsActor, input?: AdminMetricsInput): Promise<AdminMetrics>;
  getOverview(actor: InsightsActor, input?: AdminOverviewInput): Promise<AdminOverview>;
}

function requireAdmin(actor: InsightsActor): InsightsActor {
  if (!actor?.userId) {
    throw new InsightsError("INSIGHTS_UNAUTHENTICATED", "Authentication is required");
  }
  if (actor.role !== "admin" && actor.role !== "superAdmin") {
    throw new InsightsError("INSIGHTS_FORBIDDEN", "Administrator role is required");
  }
  return actor;
}

function normalizeCurrency(value: string | undefined): string {
  const currency = (value ?? "USD").toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) {
    throw new InsightsError("INSIGHTS_INVALID_INPUT", "Currency code is invalid");
  }
  return currency;
}

function clampDays(days: number | undefined): number {
  return Math.min(Math.max(days ?? 30, MIN_DAYS), MAX_DAYS);
}

/** UTC day keys for the trailing window, oldest first. */
function dayKeys(days: number, at: Date): string[] {
  const end = Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate());
  return Array.from({ length: days }, (_, index) =>
    new Date(end - (days - 1 - index) * DAY_MS).toISOString().slice(0, 10),
  );
}

function parseDate(value: Date | undefined, fallback: Date, label: string): Date {
  const parsed = value ?? fallback;
  if (Number.isNaN(parsed.getTime())) {
    throw new InsightsError("INSIGHTS_INVALID_INPUT", `${label} is invalid`);
  }
  return parsed;
}

function utcStartOfDay(at: Date): Date {
  return new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate()));
}

async function persist<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (isInsightsError(error)) throw error;
    throw new InsightsError("INSIGHTS_PERSISTENCE_FAILED", "Metrics could not be read", {
      cause: error,
    });
  }
}

interface PaymentTotals {
  volumeMinor: number;
  feesMinor: number;
  payments: number;
}

async function paymentTotals(
  database: Database,
  range: { from: Date; to: Date; currency: string },
): Promise<PaymentTotals> {
  const [transferRows, checkoutRows] = await Promise.all([
    database
      .select({
        volume: sql<string>`coalesce(sum(${transfers.amountMinor}), 0)`,
        fees: sql<string>`coalesce(sum(${transfers.feeMinor}), 0)`,
        payments: sql<string>`count(*)`,
      })
      .from(transfers)
      .where(
        and(
          eq(transfers.status, "completed"),
          eq(transfers.currency, range.currency),
          gte(transfers.createdAt, range.from),
          lte(transfers.createdAt, range.to),
        ),
      ),
    database
      .select({
        volume: sql<string>`coalesce(sum(${checkoutSessions.amountMinor}), 0)`,
        fees: sql<string>`coalesce(sum(${checkoutSessions.feeMinor}), 0)`,
        payments: sql<string>`count(*)`,
      })
      .from(checkoutSessions)
      .where(
        and(
          eq(checkoutSessions.status, "completed"),
          eq(checkoutSessions.currency, range.currency),
          gte(checkoutSessions.createdAt, range.from),
          lte(checkoutSessions.createdAt, range.to),
        ),
      ),
  ]);

  return {
    volumeMinor: Number(transferRows[0]?.volume ?? 0) + Number(checkoutRows[0]?.volume ?? 0),
    feesMinor: Number(transferRows[0]?.fees ?? 0) + Number(checkoutRows[0]?.fees ?? 0),
    payments: Number(transferRows[0]?.payments ?? 0) + Number(checkoutRows[0]?.payments ?? 0),
  };
}

async function volumeByCurrency(
  database: Database,
  from: Date,
  to: Date,
): Promise<Map<string, { volumeMinor: number; feesMinor: number }>> {
  const [transferRows, checkoutRows] = await Promise.all([
    database
      .select({
        currency: transfers.currency,
        volume: sql<string>`coalesce(sum(${transfers.amountMinor}), 0)`,
        fees: sql<string>`coalesce(sum(${transfers.feeMinor}), 0)`,
      })
      .from(transfers)
      .where(
        and(
          eq(transfers.status, "completed"),
          gte(transfers.createdAt, from),
          lte(transfers.createdAt, to),
        ),
      )
      .groupBy(transfers.currency),
    database
      .select({
        currency: checkoutSessions.currency,
        volume: sql<string>`coalesce(sum(${checkoutSessions.amountMinor}), 0)`,
        fees: sql<string>`coalesce(sum(${checkoutSessions.feeMinor}), 0)`,
      })
      .from(checkoutSessions)
      .where(
        and(
          eq(checkoutSessions.status, "completed"),
          gte(checkoutSessions.createdAt, from),
          lte(checkoutSessions.createdAt, to),
        ),
      )
      .groupBy(checkoutSessions.currency),
  ]);

  const byCurrency = new Map<string, { volumeMinor: number; feesMinor: number }>();
  for (const row of [...transferRows, ...checkoutRows]) {
    const current = byCurrency.get(row.currency) ?? { volumeMinor: 0, feesMinor: 0 };
    current.volumeMinor += Number(row.volume);
    current.feesMinor += Number(row.fees);
    byCurrency.set(row.currency, current);
  }
  return byCurrency;
}

export function createInsightsService(
  dependencies: InsightsServiceDependencies = {},
): InsightsService {
  const database = dependencies.database ?? defaultDb;
  const now = dependencies.now ?? (() => new Date());
  const notChallengeIntent = sql`(${riskEvents.meta} ->> 'kind') is distinct from 'challenge_intent'`;

  async function metricsFor(currency: string, from: Date, to: Date): Promise<AdminMetrics> {
    const [activeRows, walletRows, totals, disputeRows, riskRows] = await Promise.all([
      database
        .select({
          total: sql<string>`count(distinct ${ledgerTransactions.actorUserId})`,
        })
        .from(ledgerTransactions)
        .where(
          and(
            gte(ledgerTransactions.createdAt, from),
            lte(ledgerTransactions.createdAt, to),
            sql`${ledgerTransactions.actorUserId} is not null`,
          ),
        ),
      database
        .select({ total: sql<string>`count(*)` })
        .from(wallets)
        .where(and(eq(wallets.kind, "user"), eq(wallets.status, "active"))),
      paymentTotals(database, { from, to, currency }),
      database
        .select({ total: sql<string>`count(*)` })
        .from(disputes)
        .where(inArray(disputes.status, ["open", "under_review"])),
      database
        .select({ total: sql<string>`count(*)` })
        .from(riskEvents)
        .where(
          and(
            sql`${riskEvents.meta} ->> 'reviewedAt' is null`,
            notChallengeIntent,
            inArray(riskEvents.decision, [...FRAUD_DECISIONS]),
          ),
        ),
    ]);

    return {
      currency,
      activeUsers: Number(activeRows[0]?.total ?? 0),
      walletsCount: Number(walletRows[0]?.total ?? 0),
      totalVolumeMinor: totals.volumeMinor,
      feesCollectedMinor: totals.feesMinor,
      openDisputes: Number(disputeRows[0]?.total ?? 0),
      heldRiskEvents: Number(riskRows[0]?.total ?? 0),
    };
  }

  return {
    async getMetrics(actor, input = {}) {
      requireAdmin(actor);
      const at = now();
      const to = parseDate(input.to, at, "Range end");
      const from = parseDate(
        input.from,
        new Date(utcStartOfDay(to).getTime() - 29 * DAY_MS),
        "Range start",
      );
      if (from.getTime() > to.getTime()) {
        throw new InsightsError("INSIGHTS_INVALID_INPUT", "Range start must precede range end");
      }
      const currency = normalizeCurrency(input.currency);
      return await persist(() => metricsFor(currency, from, to));
    },

    async getOverview(actor, input = {}) {
      requireAdmin(actor);
      const days = clampDays(input.days);
      const at = now();
      const keys = dayKeys(days, at);
      const from = new Date(`${keys[0]}T00:00:00.000Z`);
      const to = at;

      return await persist(async () => {
        const [bookRows, volumeBook, systemRows, riskRows, pendingRow, disputeRows] =
          await Promise.all([
            database
              .select({
                currency: wallets.currency,
                balance: sql<string>`coalesce(sum(${wallets.balanceMinor}), 0)`,
                held: sql<string>`coalesce(sum(${wallets.heldMinor}), 0)`,
              })
              .from(wallets)
              .where(and(eq(wallets.kind, "user"), eq(wallets.status, "active")))
              .groupBy(wallets.currency),
            volumeByCurrency(database, from, to),
            database
              .select({
                currency: wallets.currency,
                systemKind: wallets.systemKind,
                balance: sql<string>`coalesce(sum(${wallets.balanceMinor}), 0)`,
                held: sql<string>`coalesce(sum(${wallets.heldMinor}), 0)`,
              })
              .from(wallets)
              .where(eq(wallets.kind, "system"))
              .groupBy(wallets.currency, wallets.systemKind)
              .orderBy(wallets.currency, wallets.systemKind),
            database
              .select({
                decision: riskEvents.decision,
                count: sql<string>`count(*)`,
              })
              .from(riskEvents)
              .where(
                and(
                  gte(riskEvents.createdAt, from),
                  lte(riskEvents.createdAt, to),
                  notChallengeIntent,
                ),
              )
              .groupBy(riskEvents.decision),
            database
              .select({ total: sql<string>`count(*)` })
              .from(riskEvents)
              .where(
                and(
                  sql`${riskEvents.meta} ->> 'reviewedAt' is null`,
                  notChallengeIntent,
                  inArray(riskEvents.decision, [...FRAUD_DECISIONS]),
                ),
              ),
            database
              .select({ status: disputes.status, count: sql<string>`count(*)` })
              .from(disputes)
              .groupBy(disputes.status),
          ]);

        const book = new Map(
          bookRows.map((row) => [
            row.currency,
            {
              walletBalanceMinor: Number(row.balance),
              heldMinor: Number(row.held),
            },
          ]),
        );
        const currencies: InsightsCurrencyBook[] = Array.from(
          new Set([...book.keys(), ...volumeBook.keys()]),
        )
          .map((currency) => ({
            currency,
            volumeMinor: volumeBook.get(currency)?.volumeMinor ?? 0,
            feesMinor: volumeBook.get(currency)?.feesMinor ?? 0,
            walletBalanceMinor: book.get(currency)?.walletBalanceMinor ?? 0,
            heldMinor: book.get(currency)?.heldMinor ?? 0,
          }))
          .sort(
            (left, right) =>
              right.volumeMinor - left.volumeMinor || left.currency.localeCompare(right.currency),
          );

        const currency =
          input.currency !== undefined
            ? normalizeCurrency(input.currency)
            : (currencies[0]?.currency ?? "USD");

        const [
          metrics,
          transferDays,
          checkoutDays,
          fraudDays,
          recentRiskRows,
          recentAuditRows,
          ruleResult,
        ] = await Promise.all([
          metricsFor(currency, from, to),
          database
            .select({
              date: sql<string>`to_char(date_trunc('day', ${transfers.createdAt} at time zone 'UTC'), 'YYYY-MM-DD')`,
              volume: sql<string>`coalesce(sum(${transfers.amountMinor}), 0)`,
              fees: sql<string>`coalesce(sum(${transfers.feeMinor}), 0)`,
              payments: sql<string>`count(*)`,
            })
            .from(transfers)
            .where(
              and(
                eq(transfers.status, "completed"),
                eq(transfers.currency, currency),
                gte(transfers.createdAt, from),
                lte(transfers.createdAt, to),
              ),
            )
            .groupBy(sql`1`)
            .orderBy(sql`1`),
          database
            .select({
              date: sql<string>`to_char(date_trunc('day', ${checkoutSessions.createdAt} at time zone 'UTC'), 'YYYY-MM-DD')`,
              volume: sql<string>`coalesce(sum(${checkoutSessions.amountMinor}), 0)`,
              fees: sql<string>`coalesce(sum(${checkoutSessions.feeMinor}), 0)`,
              payments: sql<string>`count(*)`,
            })
            .from(checkoutSessions)
            .where(
              and(
                eq(checkoutSessions.status, "completed"),
                eq(checkoutSessions.currency, currency),
                gte(checkoutSessions.createdAt, from),
                lte(checkoutSessions.createdAt, to),
              ),
            )
            .groupBy(sql`1`)
            .orderBy(sql`1`),
          database
            .select({
              date: sql<string>`to_char(date_trunc('day', ${riskEvents.createdAt} at time zone 'UTC'), 'YYYY-MM-DD')`,
              count: sql<string>`count(*)`,
            })
            .from(riskEvents)
            .where(
              and(
                gte(riskEvents.createdAt, from),
                lte(riskEvents.createdAt, to),
                notChallengeIntent,
                inArray(riskEvents.decision, [...FRAUD_DECISIONS]),
              ),
            )
            .groupBy(sql`1`)
            .orderBy(sql`1`),
          database
            .select({
              id: riskEvents.id,
              decision: riskEvents.decision,
              score: riskEvents.score,
              subjectType: riskEvents.subjectType,
              subjectId: riskEvents.subjectId,
              reason: riskEvents.reason,
              userId: riskEvents.userId,
              userName: users.name,
              userEmail: users.email,
              createdAt: riskEvents.createdAt,
            })
            .from(riskEvents)
            .leftJoin(users, eq(users.id, riskEvents.userId))
            .where(
              and(
                gte(riskEvents.createdAt, from),
                lte(riskEvents.createdAt, to),
                notChallengeIntent,
              ),
            )
            .orderBy(desc(riskEvents.createdAt))
            .limit(8),
          database
            .select({
              id: auditLogs.id,
              action: auditLogs.action,
              entityType: auditLogs.entityType,
              entityId: auditLogs.entityId,
              actorUserId: auditLogs.actorUserId,
              actorName: users.name,
              actorEmail: users.email,
              currency: auditLogs.currency,
              amountMinor: auditLogs.amountMinor,
              createdAt: auditLogs.createdAt,
            })
            .from(auditLogs)
            .leftJoin(users, eq(users.id, auditLogs.actorUserId))
            .orderBy(desc(auditLogs.createdAt))
            .limit(8),
          database.execute(sql`
              select hit ->> 'ruleCode' as "ruleCode",
                     count(*)::int as "count",
                     count(*) filter (where ${riskEvents.decision} = 'block')::int as "block",
                     count(*) filter (where ${riskEvents.decision} = 'hold')::int as "hold"
              from ${riskEvents}, jsonb_array_elements(${riskEvents.ruleHits}) as hit
              where ${riskEvents.createdAt} >= ${from}
                and ${riskEvents.meta} ->> 'kind' is distinct from 'challenge_intent'
              group by 1
              order by count(*) desc
              limit 6
            `),
        ]);

        const dayMap = new Map<string, InsightsDailyPoint>(
          keys.map((date) => [date, { date, volumeMinor: 0, feesMinor: 0, payments: 0, fraud: 0 }]),
        );
        for (const row of [...transferDays, ...checkoutDays]) {
          const point = dayMap.get(row.date);
          if (!point) continue;
          point.volumeMinor += Number(row.volume);
          point.feesMinor += Number(row.fees);
          point.payments += Number(row.payments);
        }
        for (const row of fraudDays) {
          const point = dayMap.get(row.date);
          if (point) point.fraud += Number(row.count);
        }
        const series = keys.map(
          (date) =>
            dayMap.get(date) ?? { date, volumeMinor: 0, feesMinor: 0, payments: 0, fraud: 0 },
        );

        const risk: InsightsRiskMix = {
          total: 0,
          allow: 0,
          challenge: 0,
          hold: 0,
          block: 0,
          pendingReview: Number(pendingRow[0]?.total ?? 0),
        };
        for (const row of riskRows) {
          const count = Number(row.count);
          risk.total += count;
          if (row.decision === "allow") risk.allow = count;
          if (row.decision === "challenge") risk.challenge = count;
          if (row.decision === "hold") risk.hold = count;
          if (row.decision === "block") risk.block = count;
        }

        const disputeMix: InsightsDisputeMix = {
          open: 0,
          underReview: 0,
          resolved: 0,
          withdrawn: 0,
          total: 0,
        };
        for (const row of disputeRows) {
          const count = Number(row.count);
          disputeMix.total += count;
          if (row.status === "open") disputeMix.open = count;
          if (row.status === "under_review") disputeMix.underReview = count;
          if (row.status === "resolved") disputeMix.resolved = count;
          if (row.status === "withdrawn") disputeMix.withdrawn = count;
        }

        const systemWallets: InsightsSystemWallet[] = systemRows.map((row) => ({
          currency: row.currency,
          systemKind: row.systemKind ?? "system",
          balanceMinor: Number(row.balance),
          heldMinor: Number(row.held),
        }));

        const topRules: InsightsRiskRule[] = (
          ruleResult.rows as {
            ruleCode: string | null;
            count: number;
            block: number;
            hold: number;
          }[]
        )
          .filter((row) => Boolean(row.ruleCode))
          .map((row) => ({
            ruleCode: row.ruleCode ?? "unknown",
            count: Number(row.count),
            block: Number(row.block),
            hold: Number(row.hold),
          }));

        const recentRiskEvents: InsightsRiskEvent[] = recentRiskRows.map((row) => ({
          id: row.id,
          decision: row.decision,
          score: row.score,
          subjectType: row.subjectType,
          subjectId: row.subjectId,
          reason: row.reason,
          userId: row.userId,
          userLabel: row.userName ?? row.userEmail ?? null,
          createdAt: row.createdAt,
        }));

        const recentAudit: InsightsAuditEntry[] = recentAuditRows.map((row) => ({
          id: row.id,
          action: row.action,
          entityType: row.entityType,
          entityId: row.entityId,
          actorUserId: row.actorUserId,
          actorLabel: row.actorName ?? row.actorEmail ?? null,
          currency: row.currency,
          amountMinor: row.amountMinor,
          createdAt: row.createdAt,
        }));

        return {
          days,
          currency,
          metrics,
          series,
          currencies,
          systemWallets,
          risk,
          disputes: disputeMix,
          topRules,
          recentRiskEvents,
          recentAudit,
          generatedAt: at,
        };
      });
    },
  };
}
