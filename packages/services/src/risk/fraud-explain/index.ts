// Per-payment model explanations and ranked top-3 reasons for C1 fraud.
//
// - `explainModelMargin` attributes the CatBoost margin exactly across the
//   original features (exact Shapley values per oblivious tree).
// - `rankFraudReasons` merges those contributions with the policy's rule and
//   signal reason codes into one deterministic top-3 list.
//
// Pure module: no DB, network or server-only imports.

export {
  MAX_EXACT_SHAPLEY_FEATURES,
  buildBinaryVector,
  explainModelMargin,
  explainTree,
  type ModelFeatureNames,
  type ModelMarginExplanation,
} from "./contributions";
export {
  rankFraudReasons,
  toPersistedTopReasons,
  type FraudReasonInput,
  type FraudReasonRanking,
  type FraudTopReason,
  type FraudTopReasonSource,
  type PersistedTopReason,
} from "./reasons";
