// Feature engineering for the TrustPay QR fraud detector.
//
// Reproduces, field for field, the 34 features the CatBoost model was trained
// on (`tooling/models/catboost/train_catboost.py`, feature groups
// core+engineered+scenario). Any change here invalidates the model, so the
// golden test in `packages/services/tests/fraud-detection.test.ts` checks the
// full vector against CatBoost's own predictions.
//
// Pure module: no `server-only`, DB or network imports.

export interface FraudFeatureInput {
  /** Payment amount in DZD major units (e.g. 2500.5). */
  amountDzd: number;
  channel: string;
  merchantSectorNaa: string;
  merchantWilaya: string;
  scfRevenueAccount: string;
  payerHomeWilaya: string;
  ipWilaya: string;
  deviceOs: string;
  deviceAgeDays: number;
  failedPins1h: number;
  /** Payment time; ISO-8601 string or Date. */
  eventTime: string | Date;
  /** Wall-clock offset used for the calendar features. Defaults to +60 (Algeria). */
  timezoneOffsetMinutes?: number;
  payerTxnCount1h: number;
  payerAmountSum1h: number;
  deviceTxnCount1h: number;
  merchantTxnCount1h: number;
}

export interface ChannelAmountLogStats {
  mean: number;
  std: number;
}

export interface FraudFeatureLayout {
  featureOrder: readonly string[];
  floatFeatureNames: readonly string[];
  catFeatureNames: readonly string[];
  channelAmountLogStats: Record<string, ChannelAmountLogStats>;
}

export interface FraudFeatures {
  /** Named feature vector exactly as used in training. */
  values: Record<string, number | string>;
  /** Float features in model order. */
  floats: number[];
  /** Categorical features in model order. */
  cats: string[];
}

const HOUR_MS = 3_600_000;

interface LocalParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  /** Monday = 0, matching pandas `dt.day_of_week`. */
  dow: number;
}

function partsFromUtcDate(date: Date): LocalParts {
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
    hour: date.getUTCHours(),
    dow: (date.getUTCDay() + 6) % 7,
  };
}

function localParts(eventTime: string | Date, offsetMinutes: number): LocalParts {
  if (typeof eventTime === "string") {
    const trimmed = eventTime.trim();
    // A timestamp without an offset is already wall-clock time (the dataset's
    // naive local timestamps); shifting it again would double-apply the zone.
    if (!/(?:Z|[+-]\d{2}:?\d{2})$/i.test(trimmed)) {
      const match = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(trimmed);
      if (!match) throw new Error("eventTime is not a valid timestamp");
      const [year, month, day, hour] = [match[1], match[2], match[3], match[4] ?? "0"].map(Number);
      const probe = new Date(Date.UTC(year!, (month ?? 1) - 1, day ?? 1));
      return {
        year: year!,
        month: month!,
        day: day!,
        hour: hour!,
        dow: (probe.getUTCDay() + 6) % 7,
      };
    }
  }
  const epochMs = eventTime instanceof Date ? eventTime.getTime() : Date.parse(eventTime);
  if (!Number.isFinite(epochMs)) throw new Error("eventTime is not a valid timestamp");
  return partsFromUtcDate(new Date(epochMs + offsetMinutes * 60_000));
}

function maxFinite(values: readonly number[]): number {
  // pandas `.max(axis=1)` skips NaN, so mirror that instead of propagating it.
  const finite = values.filter((value) => Number.isFinite(value));
  return finite.length > 0 ? Math.max(...finite) : 0;
}

export function isNightHour(hour: number): boolean {
  return hour >= 22 || hour <= 5;
}

/**
 * Build the model feature vector for one QR payment.
 *
 * `eventTime` is converted to Algeria wall-clock time (UTC+1 by default)
 * before the calendar features are derived, matching the dataset's naive
 * local timestamps.
 */
export function buildFraudFeatures(
  input: FraudFeatureInput,
  layout: FraudFeatureLayout,
): FraudFeatures {
  if (!Number.isFinite(input.amountDzd) || input.amountDzd <= 0) {
    throw new Error("amountDzd must be a positive number");
  }
  const offset = input.timezoneOffsetMinutes ?? 60;
  const time = localParts(input.eventTime, offset);
  const hour = time.hour;
  const isNight = isNightHour(hour) ? 1 : 0;
  const deviceIsNew = input.deviceAgeDays < 7 ? 1 : 0;
  // The training pipeline stored these engineered columns as float32, so
  // round the same way to keep the served vector bit-comparable.
  const amountLog = Math.fround(Math.log1p(input.amountDzd));
  const channelStats = Object.hasOwn(layout.channelAmountLogStats, input.channel)
    ? layout.channelAmountLogStats[input.channel]!
    : { mean: 0, std: 1 };
  const channelStd = channelStats.std > 0 ? channelStats.std : 1;
  const velocityMax = Math.fround(
    maxFinite([input.payerTxnCount1h, input.deviceTxnCount1h, input.merchantTxnCount1h]),
  );

  const values: Record<string, number | string> = {
    channel: input.channel,
    amount_dzd: input.amountDzd,
    merchant_sector_naa: input.merchantSectorNaa,
    merchant_wilaya: input.merchantWilaya,
    scf_revenue_account: input.scfRevenueAccount,
    payer_home_wilaya: input.payerHomeWilaya,
    ip_wilaya: input.ipWilaya,
    ip_mismatch: input.ipWilaya === input.payerHomeWilaya ? 0 : 1,
    geo_mismatch: input.ipWilaya === input.merchantWilaya ? 0 : 1,
    device_os: input.deviceOs,
    device_age_days: input.deviceAgeDays,
    device_is_new: deviceIsNew,
    hour_of_day: hour,
    is_night: isNight,
    failed_pins_1h: input.failedPins1h,
    payer_txn_count_1h: input.payerTxnCount1h,
    payer_amount_sum_1h: input.payerAmountSum1h,
    device_txn_count_1h: input.deviceTxnCount1h,
    merchant_txn_count_1h: input.merchantTxnCount1h,
    dow: time.dow,
    day_of_month: time.day,
    month_idx: (time.year - 2026) * 12 + time.month,
    is_weekend: time.dow >= 5 ? 1 : 0,
    hour_sin: Math.fround(Math.sin((2 * Math.PI * hour) / 24)),
    hour_cos: Math.fround(Math.cos((2 * Math.PI * hour) / 24)),
    amount_log: amountLog,
    amount_channel_z: Math.fround((amountLog - channelStats.mean) / channelStd),
    is_round_100: input.amountDzd % 100 === 0 ? 1 : 0,
    is_round_1000: input.amountDzd % 1000 === 0 ? 1 : 0,
    payer_amt_ratio: Math.fround(input.payerAmountSum1h / (input.amountDzd + 1)),
    velocity_max: velocityMax,
    night_new_device: isNight * deviceIsNew,
    small_amount: input.amountDzd < 5000 ? 1 : 0,
    pins_gt0: input.failedPins1h > 0 ? 1 : 0,
  };

  const floats = layout.floatFeatureNames.map((name) => Number(values[name] ?? 0));
  const cats = layout.catFeatureNames.map((name) => String(values[name] ?? ""));
  return { values, floats, cats };
}

/** Milliseconds in one hour; exported for velocity windows in callers. */
export const ONE_HOUR_MS = HOUR_MS;
