// Dependency-free CatBoost inference for the TrustPay QR fraud detector.
//
// The model is a CatBoost classifier exported from the trained model and
// serialised as plain tables (see
// `tooling/models/catboost/export_serving_bundle.py`). The current improved
// model uses CatBoost's JSON export format for non-symmetric Depthwise trees;
// the runtime also keeps the legacy oblivious-tree path for hand-computed
// explanation fixtures. Both paths mirror CatBoost's own inference semantics:
// float feature binarisation, one-hot categorical splits, CTR
// (target-statistics) features and tree evaluation.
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

export interface CatBoostObliviousModel {
  treeFormat?: "oblivious";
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

export interface BinaryCtrDefinition {
  identifier: string;
  ctrType: string;
  /** Indices into the categorical feature vector, in hash-combine order. */
  catFeatureIndexes: number[];
  priorNumerator: number;
  priorDenominator: number;
  shift: number;
  scale: number;
  targetBorderIndex: number;
}

export interface BinaryCtrTable {
  counterDenominator: number;
  /** Decimal uint64 hash -> row: [negative, positive] for Borders, [count] for Counter. */
  rows: Record<string, number[]>;
}

/**
 * Compact converted CatBoost JSON tree node.
 *
 * A leaf is a plain number (the margin delta). A split is a five-element tuple
 * `[splitType, featureIndex, borderOrHash, falseChild, trueChild]`, where
 * splitType 0 = FloatFeature, 1 = OneHotFeature (featureIndex is the
 * categorical feature index and borderOrHash is the signed int32 category
 * hash), and 2 = OnlineCtr (featureIndex is the CTR definition index).
 */
export type CatBoostBinaryTreeNode =
  | number
  | [0 | 1 | 2, number, number, CatBoostBinaryTreeNode, CatBoostBinaryTreeNode];

export interface CatBoostBinaryModel {
  treeFormat: "binary-json";
  treeCount: number;
  scale: number;
  bias: number;
  floatFeatureCount: number;
  catFeatureCount: number;
  catFeaturesHashes: Record<string, number>;
  unknownCatHash: number;
  ctrs: BinaryCtrDefinition[];
  ctrData: Record<string, BinaryCtrTable>;
  trees: CatBoostBinaryTreeNode[];
}

export type CatBoostModel = CatBoostObliviousModel | CatBoostBinaryModel;

export function isBinaryCatBoostModel(model: CatBoostModel): model is CatBoostBinaryModel {
  return model.treeFormat === "binary-json";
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
  model: CatBoostObliviousModel,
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

function predictObliviousMargin(
  model: CatBoostObliviousModel,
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

/** Resolve every binary-model CTR value for one payment, matching CatBoost JSON. */
export function resolveBinaryCtrValues(
  model: CatBoostBinaryModel,
  catHashes: readonly bigint[],
): number[] {
  const values = Array.from({ length: model.ctrs.length }, () => 0);
  for (let index = 0; index < model.ctrs.length; index += 1) {
    const ctr = model.ctrs[index]!;
    let combined = 0n;
    for (const catIndex of ctr.catFeatureIndexes) {
      combined = calcHash(combined, catHashes[catIndex] ?? 0n);
    }
    const table = model.ctrData[ctr.identifier];
    const key = combined.toString();
    const row = table !== undefined && Object.hasOwn(table.rows, key) ? table.rows[key] : undefined;
    let countInClass = 0;
    let totalCount = 0;
    if (ctr.ctrType === "Borders") {
      const negative = row?.[0] ?? 0;
      const positive = row?.[1] ?? 0;
      countInClass = positive;
      totalCount = negative + positive;
    } else {
      // Counter and FeatureFreq share the frequency table layout.
      countInClass = row?.[0] ?? 0;
      totalCount = table?.counterDenominator ?? 0;
    }
    const rawValue = (countInClass + ctr.priorNumerator) / (totalCount + ctr.priorDenominator);
    values[index] = (rawValue + ctr.shift) * ctr.scale;
  }
  return values;
}

/** Signed int32 categorical hashes for one payment in layout order. */
export function resolveBinaryCatHashes(
  model: CatBoostBinaryModel,
  catFeatures: readonly string[],
): number[] {
  const hashes = Array.from({ length: model.catFeatureCount }, () => 0);
  for (let index = 0; index < model.catFeatureCount; index += 1) {
    const raw = catFeatures[index] ?? "";
    const hash = Object.hasOwn(model.catFeaturesHashes, raw)
      ? model.catFeaturesHashes[raw]
      : undefined;
    hashes[index] = hash === undefined ? model.unknownCatHash : hash;
  }
  return hashes;
}

function predictBinaryMargin(
  model: CatBoostBinaryModel,
  floatFeatures: readonly number[],
  catFeatures: readonly string[],
): number {
  const catHashesS32 = resolveBinaryCatHashes(model, catFeatures);
  const catHashesBig = catHashesS32.map((hash) => BigInt(hash));
  const ctrValues = resolveBinaryCtrValues(model, catHashesBig);

  let result = 0;
  for (const tree of model.trees) {
    let current = tree;
    while (Array.isArray(current)) {
      const splitType = current[0];
      const featureIndex = current[1];
      const param = current[2];
      let goTrue: boolean;
      if (splitType === 0) {
        const value = Math.fround(floatFeatures[featureIndex] ?? 0);
        goTrue = value > Math.fround(param);
      } else if (splitType === 1) {
        goTrue = ((catHashesS32[featureIndex] ?? 0) | 0) === (param | 0);
      } else {
        goTrue = (ctrValues[featureIndex] ?? 0) > Math.fround(param);
      }
      current = goTrue ? current[4] : current[3];
    }
    result += current;
  }
  return model.scale * result + model.bias;
}

/** Raw CatBoost margin (logit) for one payment. */
export function predictMargin(
  model: CatBoostModel,
  floatFeatures: readonly number[],
  catFeatures: readonly string[],
): number {
  return isBinaryCatBoostModel(model)
    ? predictBinaryMargin(model, floatFeatures, catFeatures)
    : predictObliviousMargin(model, floatFeatures, catFeatures);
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
