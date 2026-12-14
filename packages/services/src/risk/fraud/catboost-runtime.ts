// Dependency-free CatBoost inference for the TrustPay QR fraud detector.
//
// The model is a CatBoost classifier exported from the trained
// `best_model.cbm` and serialised as plain tables (see
// `tooling/models/catboost/export_serving_bundle.py`). This runtime mirrors
// CatBoost's own Python export (`apply_catboost_model`) exactly: float feature
// binarisation, one-hot categorical splits, CTR (target-statistics) features
// and oblivious tree evaluation.
//
// Pure module: no `server-only`, DB or network imports, so it is directly
// `bun test`-able.

export interface CatBoostTree {
  depth: number;
  /** Border index into the binarised feature value for each split. */
  splitBorder: number[];
  /** Index into the combined binary-feature array. */
  splitFeatureIndex: number[];
  splitXorMask: number[];
  /** 2^depth margin deltas, indexed by the leaf index. */
  leafValues: number[];
}

export interface BinarizedIndex {
  binIndex: number;
  checkValueEqual: boolean;
  value: number;
}

export interface ModelCtr {
  baseHash: string;
  ctrType: string;
  targetBorderIndex: number;
  priorNumerator: number;
  priorDenominator: number;
  shift: number;
  scale: number;
}

export interface CompressedCtr {
  catFeatureIndexes: number[];
  binarizedIndexes: BinarizedIndex[];
  ctrs: ModelCtr[];
}

export interface CtrMeanHistory {
  sum: number;
  count: number;
}

export interface CtrTable {
  counterDenominator: number;
  targetClassesCount: number;
  /** Decimal uint64 hash -> bucket index. */
  indexHashViewer: Record<string, number>;
  /** Flat per-bucket class counts (bucket * classes + class). */
  ctrTotal: number[];
  ctrMeanHistory: CtrMeanHistory[];
}

export interface CatBoostModel {
  treeCount: number;
  scale: number;
  biases: number[];
  floatFeaturesIndex: number[];
  floatFeatureBorders: number[][];
  catFeaturesIndex: number[];
  catFeaturesHashes: Record<string, number>;
  unknownCatHash: number;
  oneHotCatFeatureIndex: number[];
  oneHotHashValues: number[][];
  ctrFeatureBorders: number[][];
  compressedModelCtrs: CompressedCtr[];
  ctrData: Record<string, CtrTable>;
  trees: CatBoostTree[];
}

const HASH_MASK = 0xffffffffffffffffn;
const HASH_MAGIC = 0x4906ba494954cb65n;

/** CatBoost's 64-bit hash combine (same constants as the generated export). */
export function calcHash(a: bigint, b: bigint): bigint {
  return (HASH_MAGIC * ((a + HASH_MAGIC * b) & HASH_MASK)) & HASH_MASK;
}

function calcCtr(ctr: ModelCtr, countInClass: number, totalCount: number): number {
  const value = (countInClass + ctr.priorNumerator) / (totalCount + ctr.priorDenominator);
  return (value + ctr.shift) * ctr.scale;
}

function catHash(model: CatBoostModel, value: string): number {
  const hash = Object.hasOwn(model.catFeaturesHashes, value)
    ? model.catFeaturesHashes[value]
    : undefined;
  return hash === undefined ? model.unknownCatHash : hash;
}

function calcCtrHashes(
  binaryFeatures: readonly number[],
  catHashes: readonly bigint[],
  compressed: CompressedCtr,
): bigint {
  let result = 0n;
  for (const catIndex of compressed.catFeatureIndexes) {
    result = calcHash(result, catHashes[catIndex] ?? 0n);
  }
  for (const item of compressed.binarizedIndexes) {
    const binary = binaryFeatures[item.binIndex] ?? 0;
    const value = item.checkValueEqual
      ? binary === item.value
        ? 1n
        : 0n
      : binary >= item.value
        ? 1n
        : 0n;
    result = calcHash(result, value);
  }
  return result;
}

function resolveCtrValues(
  model: CatBoostModel,
  binaryFeatures: readonly number[],
  catHashes: readonly bigint[],
  out: number[],
): void {
  let resultIndex = 0;
  for (const compressed of model.compressedModelCtrs) {
    const ctrHash = calcCtrHashes(binaryFeatures, catHashes, compressed);
    for (const ctr of compressed.ctrs) {
      const table = model.ctrData[ctr.baseHash];
      const key = ctrHash.toString();
      const bucket =
        table !== undefined && Object.hasOwn(table.indexHashViewer, key)
          ? table.indexHashViewer[key]
          : undefined;
      if (table === undefined || bucket === undefined) {
        out[resultIndex] = calcCtr(ctr, 0, 0);
      } else if (
        ctr.ctrType === "BinarizedTargetMeanValue" ||
        ctr.ctrType === "FloatTargetMeanValue"
      ) {
        const history = table.ctrMeanHistory[bucket];
        out[resultIndex] = calcCtr(ctr, history?.sum ?? 0, history?.count ?? 0);
      } else if (ctr.ctrType === "Counter" || ctr.ctrType === "FeatureFreq") {
        out[resultIndex] = calcCtr(ctr, table.ctrTotal[bucket] ?? 0, table.counterDenominator);
      } else if (ctr.ctrType === "Buckets") {
        const classes = table.targetClassesCount;
        let total = 0;
        for (let classId = 0; classId < classes; classId += 1) {
          total += table.ctrTotal[bucket * classes + classId] ?? 0;
        }
        const good = table.ctrTotal[bucket * classes + ctr.targetBorderIndex] ?? 0;
        out[resultIndex] = calcCtr(ctr, good, total);
      } else if (table.targetClassesCount > 2) {
        let good = 0;
        let total = 0;
        const classes = table.targetClassesCount;
        for (let classId = 0; classId <= ctr.targetBorderIndex; classId += 1) {
          total += table.ctrTotal[bucket * classes + classId] ?? 0;
        }
        for (let classId = ctr.targetBorderIndex + 1; classId < classes; classId += 1) {
          good += table.ctrTotal[bucket * classes + classId] ?? 0;
        }
        total += good;
        out[resultIndex] = calcCtr(ctr, good, total);
      } else {
        const negative = table.ctrTotal[bucket * 2] ?? 0;
        const positive = table.ctrTotal[bucket * 2 + 1] ?? 0;
        out[resultIndex] = calcCtr(ctr, positive, negative + positive);
      }
      resultIndex += 1;
    }
  }
}

/** Raw CatBoost margin (logit) for one payment. */
export function predictMargin(
  model: CatBoostModel,
  floatFeatures: readonly number[],
  catFeatures: readonly string[],
): number {
  const binaryFeatures: number[] = [];
  for (let i = 0; i < model.floatFeatureBorders.length; i += 1) {
    const borders = model.floatFeatureBorders[i]!;
    if (borders.length === 0) continue;
    // CatBoost stores float features and borders as float32, so round both
    // sides before comparing (the generated Python export compares float64).
    const value = Math.fround(floatFeatures[model.floatFeaturesIndex[i]!] ?? 0);
    let bin = 0;
    for (const border of borders) {
      if (value > Math.fround(border)) bin += 1;
    }
    binaryFeatures.push(bin);
  }

  const catHashes: bigint[] = [];
  for (let i = 0; i < model.catFeaturesIndex.length; i += 1) {
    catHashes.push(BigInt(catHash(model, catFeatures[i] ?? "")));
  }

  if (model.oneHotCatFeatureIndex.length > 0) {
    const packed = new Map<number, number>();
    model.catFeaturesIndex.forEach((original, index) => packed.set(original, index));
    for (let i = 0; i < model.oneHotCatFeatureIndex.length; i += 1) {
      const catIndex = packed.get(model.oneHotCatFeatureIndex[i]!) ?? 0;
      const hash = catHashes[catIndex] ?? 0n;
      const values = model.oneHotHashValues[i] ?? [];
      if (values.length === 0) continue;
      let bin = 0;
      for (let borderIndex = 0; borderIndex < values.length; borderIndex += 1) {
        if (hash === BigInt(values[borderIndex]!)) bin |= borderIndex + 1;
      }
      binaryFeatures.push(bin);
    }
  }

  if (model.compressedModelCtrs.length > 0) {
    const ctrs: number[] = [];
    resolveCtrValues(model, binaryFeatures, catHashes, ctrs);
    for (let i = 0; i < model.ctrFeatureBorders.length; i += 1) {
      let bin = 0;
      for (const border of model.ctrFeatureBorders[i]!) {
        if ((ctrs[i] ?? 0) > border) bin += 1;
      }
      binaryFeatures.push(bin);
    }
  }

  let result = 0;
  for (const tree of model.trees) {
    let index = 0;
    for (let depth = 0; depth < tree.depth; depth += 1) {
      const feature = binaryFeatures[tree.splitFeatureIndex[depth]!] ?? 0;
      const value = (feature ^ tree.splitXorMask[depth]!) >= tree.splitBorder[depth]! ? 1 : 0;
      index |= value << depth;
    }
    result += tree.leafValues[index] ?? 0;
  }
  return model.scale * result + (model.biases[0] ?? 0);
}

/** Probability of fraud for one payment (Logloss link). */
export function predictFraudProbability(
  model: CatBoostModel,
  floatFeatures: readonly number[],
  catFeatures: readonly string[],
): number {
  const margin = predictMargin(model, floatFeatures, catFeatures);
  return 1 / (1 + Math.exp(-margin));
}
