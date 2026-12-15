// Exact per-payment feature contributions for the served CatBoost detector.
//
// The bundle is an oblivious-tree ensemble (all nodes at a depth share one
// split), so each tree is a small game over the features on the payment's
// path. Contributions are exact Shapley values of that game under a uniform
// background over feature subsets: for a subset S of known path features the
// tree value v(S) is the expected leaf when unknown splits take either branch
// with probability 1/2, and
//
//   phi_f = sum over S subset of N\{f} of
//           |S|! (k-|S|-1)! / k! * (v(S ∪ {f}) - v(S)).
//
// With the uniform background the empty-set value is the mean leaf, so
// sum(phi) = leaf(x) - mean(leaf) per tree, and over the ensemble
// sum(contributions) = margin - expectedMargin exactly. That additivity is
// asserted by the tests. This is the same Shapley definition as TreeSHAP
// (Lundberg, Erion & Lee, 2018) evaluated by explicit subset enumeration,
// which is practical because CatBoost trees here are depth 6; deeper trees
// fall back to exact tree-path contributions (Saabas), which keeps additivity
// but gives a coarser credit split.
//
// Pure module: no DB, network or server-only imports.

import type { CatBoostModel, CatBoostTree } from "../fraud/catboost-runtime";

/** Above this many distinct path features the exact subset enumeration is skipped. */
export const MAX_EXACT_SHAPLEY_FEATURES = 10;

/** Original feature names for the model's float and categorical inputs. */
export interface ModelFeatureNames {
  floatFeatureNames: readonly string[];
  catFeatureNames: readonly string[];
}

export interface ModelMarginExplanation {
  /** Ensemble margin (logit) for this payment. */
  margin: number;
  /** Mean margin under the uniform background: scale * mean(leaf) + bias. */
  expectedMargin: number;
  /** Signed contribution per original feature, aggregated over trees. */
  contributions: { feature: string; contribution: number }[];
  /** `margin - expectedMargin - sum(contributions)`; zero up to float error. */
  additivityResidual: number;
  /** Trees explained with exact Shapley values. */
  exactTrees: number;
  /** Trees explained with path contributions (depth above the exact cap). */
  pathTrees: number;
}

function factorial(value: number): number {
  let result = 1;
  for (let index = 2; index <= value; index += 1) result *= index;
  return result;
}

function popcount(value: number): number {
  let count = 0;
  let rest = value;
  while (rest !== 0) {
    rest &= rest - 1;
    count += 1;
  }
  return count;
}

const HASH_MAGIC = 0x4906ba494954cb65n;
const HASH_MASK = 0xffffffffffffffffn;

function combineHashes(a: bigint, b: bigint): bigint {
  return (HASH_MAGIC * ((a + HASH_MAGIC * b) & HASH_MASK)) & HASH_MASK;
}

interface BinaryVector {
  values: number[];
  /** Original feature names encoded by each binary entry (CTRs can combine several). */
  sources: string[][];
}

/**
 * Rebuild the combined binary-feature vector exactly like `predictMargin`, and
 * remember which original feature each entry came from. The tests assert the
 * rebuilt vector reproduces the served margin, so this cannot silently drift.
 */
export function buildBinaryVector(
  model: CatBoostModel,
  floatFeatures: readonly number[],
  catFeatures: readonly string[],
  names: ModelFeatureNames,
): BinaryVector {
  const values: number[] = [];
  const sources: string[][] = [];
  const push = (value: number, source: readonly string[]): void => {
    sources.push(source.filter(Boolean));
    values.push(value);
  };

  for (let i = 0; i < model.floatFeatureBorders.length; i += 1) {
    const borders = model.floatFeatureBorders[i] ?? [];
    if (borders.length === 0) continue;
    const originalIndex = model.floatFeaturesIndex[i] ?? i;
    // Same float32 rounding as the runtime and the generated Python export.
    const value = Math.fround(floatFeatures[originalIndex] ?? 0);
    let bin = 0;
    for (const border of borders) {
      if (value > Math.fround(border)) bin += 1;
    }
    push(bin, [names.floatFeatureNames[originalIndex] ?? `f${originalIndex}`]);
  }

  const catHashes: bigint[] = [];
  for (let i = 0; i < model.catFeaturesIndex.length; i += 1) {
    const raw = catFeatures[i] ?? "";
    const hash = Object.hasOwn(model.catFeaturesHashes, raw)
      ? model.catFeaturesHashes[raw]
      : undefined;
    catHashes.push(BigInt(hash === undefined ? model.unknownCatHash : hash));
  }

  const packed = new Map<number, number>();
  model.catFeaturesIndex.forEach((original, index) => packed.set(original, index));

  if (model.oneHotCatFeatureIndex.length > 0) {
    for (let i = 0; i < model.oneHotCatFeatureIndex.length; i += 1) {
      const catIndex = packed.get(model.oneHotCatFeatureIndex[i] ?? 0) ?? 0;
      const hash = catHashes[catIndex] ?? 0n;
      const hashes = model.oneHotHashValues[i] ?? [];
      if (hashes.length === 0) continue;
      let bin = 0;
      for (let borderIndex = 0; borderIndex < hashes.length; borderIndex += 1) {
        if (hash === BigInt(hashes[borderIndex] ?? 0)) bin |= borderIndex + 1;
      }
      push(bin, [names.catFeatureNames[catIndex] ?? `c${catIndex}`]);
    }
  }

  if (model.compressedModelCtrs.length > 0) {
    const ctrValues = resolveCtrValues(model, values, catHashes);
    let ctrIndex = 0;
    for (const compressed of model.compressedModelCtrs) {
      const involved = compressed.catFeatureIndexes.map((original) => {
        const catIndex = packed.get(original) ?? 0;
        return names.catFeatureNames[catIndex] ?? `c${catIndex}`;
      });
      for (let i = 0; i < compressed.ctrs.length; i += 1) {
        const borders = model.ctrFeatureBorders[ctrIndex] ?? [];
        const ctrValue = ctrValues[ctrIndex] ?? 0;
        let bin = 0;
        for (const border of borders) {
          if (ctrValue > border) bin += 1;
        }
        push(bin, involved);
        ctrIndex += 1;
      }
    }
  }

  return { values, sources };
}

/** Resolve every CTR value exactly like the serving runtime. */
function resolveCtrValues(
  model: CatBoostModel,
  binaryFeatures: readonly number[],
  catHashes: readonly bigint[],
): number[] {
  const resolved: number[] = [];
  for (const compressed of model.compressedModelCtrs) {
    let ctrHash = 0n;
    for (const catIndex of compressed.catFeatureIndexes) {
      ctrHash = combineHashes(ctrHash, catHashes[catIndex] ?? 0n);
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
      ctrHash = combineHashes(ctrHash, value);
    }
    for (const ctr of compressed.ctrs) {
      const table = model.ctrData[ctr.baseHash];
      const key = ctrHash.toString();
      const bucket =
        table !== undefined && Object.hasOwn(table.indexHashViewer, key)
          ? table.indexHashViewer[key]
          : undefined;
      const calc = (countInClass: number, totalCount: number): number =>
        ((countInClass + ctr.priorNumerator) / (totalCount + ctr.priorDenominator) + ctr.shift) *
        ctr.scale;
      if (table === undefined || bucket === undefined) {
        resolved.push(calc(0, 0));
      } else if (
        ctr.ctrType === "BinarizedTargetMeanValue" ||
        ctr.ctrType === "FloatTargetMeanValue"
      ) {
        const history = table.ctrMeanHistory[bucket];
        resolved.push(calc(history?.sum ?? 0, history?.count ?? 0));
      } else if (ctr.ctrType === "Counter" || ctr.ctrType === "FeatureFreq") {
        resolved.push(calc(table.ctrTotal[bucket] ?? 0, table.counterDenominator));
      } else if (ctr.ctrType === "Buckets") {
        const classes = table.targetClassesCount;
        let total = 0;
        for (let classId = 0; classId < classes; classId += 1) {
          total += table.ctrTotal[bucket * classes + classId] ?? 0;
        }
        const good = table.ctrTotal[bucket * classes + ctr.targetBorderIndex] ?? 0;
        resolved.push(calc(good, total));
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
        resolved.push(calc(good, total));
      } else {
        const negative = table.ctrTotal[bucket * 2] ?? 0;
        const positive = table.ctrTotal[bucket * 2 + 1] ?? 0;
        resolved.push(calc(positive, negative + positive));
      }
    }
  }
  return resolved;
}

interface TreeGame {
  depth: number;
  features: number[];
  branches: number[];
  uniqueFeatures: number[];
  bitOf: Map<number, number>;
  tree: CatBoostTree;
}

function treeGame(tree: CatBoostTree, binary: readonly number[]): TreeGame {
  const features: number[] = [];
  const branches: number[] = [];
  for (let depth = 0; depth < tree.depth; depth += 1) {
    const feature = tree.splitFeatureIndex[depth] ?? 0;
    const value = binary[feature] ?? 0;
    features.push(feature);
    branches.push(
      (value ^ (tree.splitXorMask[depth] ?? 0)) >= (tree.splitBorder[depth] ?? 0) ? 1 : 0,
    );
  }
  const uniqueFeatures = [...new Set(features)];
  return {
    depth: tree.depth,
    features,
    branches,
    uniqueFeatures,
    bitOf: new Map(uniqueFeatures.map((feature, index) => [feature, index])),
    tree,
  };
}

/** Expected leaf value when `knownMask` features are fixed and the rest are uniform. */
function expectedLeaf(game: TreeGame, knownMask: number, depth = 0, leafIndex = 0): number {
  if (depth === game.depth) return game.tree.leafValues[leafIndex] ?? 0;
  const feature = game.features[depth] ?? 0;
  const bit = game.bitOf.get(feature) ?? 0;
  const branch = game.branches[depth] ?? 0;
  if ((knownMask & (1 << bit)) !== 0) {
    return expectedLeaf(game, knownMask, depth + 1, leafIndex | (branch << depth));
  }
  return (
    0.5 * expectedLeaf(game, knownMask, depth + 1, leafIndex) +
    0.5 * expectedLeaf(game, knownMask, depth + 1, leafIndex | (1 << depth))
  );
}

/** Mean leaf of a tree (uniform background over all paths). */
function meanLeaf(tree: CatBoostTree): number {
  if (tree.leafValues.length === 0) return 0;
  let sum = 0;
  for (const value of tree.leafValues) sum += value;
  return sum / tree.leafValues.length;
}

/**
 * Exact Shapley values of one tree (binary feature index -> contribution).
 * Enumerates the 2^k subsets of the k distinct features on the path; k is at
 * most the tree depth, and the cost is 3^k expected-leaf evaluations.
 */
function exactTreeShapley(tree: CatBoostTree, binary: readonly number[]): Map<number, number> {
  const game = treeGame(tree, binary);
  const k = game.uniqueFeatures.length;
  const size = 2 ** k;
  const values = Array.from({ length: size }, () => 0);
  for (let mask = 0; mask < size; mask += 1) values[mask] = expectedLeaf(game, mask);

  const weights = Array.from({ length: Math.max(k, 1) }, () => 0);
  for (let subsetSize = 0; subsetSize < k; subsetSize += 1) {
    weights[subsetSize] = (factorial(subsetSize) * factorial(k - subsetSize - 1)) / factorial(k);
  }

  const result = new Map<number, number>();
  for (const feature of game.uniqueFeatures) {
    const bit = game.bitOf.get(feature) ?? 0;
    let phi = 0;
    for (let mask = 0; mask < size; mask += 1) {
      if ((mask & (1 << bit)) !== 0) continue;
      phi +=
        (weights[popcount(mask)] ?? 0) * ((values[mask | (1 << bit)] ?? 0) - (values[mask] ?? 0));
    }
    result.set(feature, phi);
  }
  return result;
}

/** Exact tree-path (Saabas) contributions, used only for very deep trees. */
function pathTreeContributions(tree: CatBoostTree, binary: readonly number[]): Map<number, number> {
  const game = treeGame(tree, binary);
  const result = new Map<number, number>();
  let prefixMask = 0;
  let parent = expectedLeaf(game, 0);
  for (let depth = 0; depth < game.depth; depth += 1) {
    const feature = game.features[depth] ?? 0;
    const bit = game.bitOf.get(feature) ?? 0;
    prefixMask |= 1 << bit;
    const child = expectedLeaf(game, prefixMask);
    result.set(feature, (result.get(feature) ?? 0) + (child - parent));
    parent = child;
  }
  return result;
}

/**
 * Explain one tree: exact Shapley values for shallow trees, path contributions
 * above the exact cap. Exposed for hand-computed fixtures.
 */
export function explainTree(tree: CatBoostTree, binary: readonly number[]): Map<number, number> {
  const game = treeGame(tree, binary);
  return game.uniqueFeatures.length <= MAX_EXACT_SHAPLEY_FEATURES
    ? exactTreeShapley(tree, binary)
    : pathTreeContributions(tree, binary);
}

/**
 * Explain one ensemble margin. Contributions are in margin (logit) units and
 * sum to `margin - expectedMargin` up to floating-point error.
 */
export function explainModelMargin(
  model: CatBoostModel,
  floatFeatures: readonly number[],
  catFeatures: readonly string[],
  names: ModelFeatureNames,
): ModelMarginExplanation {
  const binary = buildBinaryVector(model, floatFeatures, catFeatures, names);
  const perFeature = new Map<string, number>();
  let marginWithoutBias = 0;
  let expectedWithoutBias = 0;
  let exactTrees = 0;
  let pathTrees = 0;

  for (const tree of model.trees) {
    const game = treeGame(tree, binary.values);
    const exact = game.uniqueFeatures.length <= MAX_EXACT_SHAPLEY_FEATURES;
    const contributions = explainTree(tree, binary.values);
    if (exact) exactTrees += 1;
    else pathTrees += 1;

    // The payment's own leaf.
    let leafIndex = 0;
    for (let depth = 0; depth < tree.depth; depth += 1) {
      leafIndex |= (game.branches[depth] ?? 0) << depth;
    }
    marginWithoutBias += tree.leafValues[leafIndex] ?? 0;
    expectedWithoutBias += meanLeaf(tree);

    for (const [binaryIndex, phi] of contributions) {
      const sources = binary.sources[binaryIndex] ?? [];
      if (sources.length === 0) continue;
      const share = phi / sources.length;
      for (const feature of sources) {
        perFeature.set(feature, (perFeature.get(feature) ?? 0) + share);
      }
    }
  }

  const scale = model.scale;
  const margin = scale * marginWithoutBias + (model.biases[0] ?? 0);
  const expectedMargin = scale * expectedWithoutBias + (model.biases[0] ?? 0);
  const contributions = [...perFeature.entries()]
    .map(([feature, contribution]) => ({ feature, contribution: contribution * scale }))
    .sort(
      (a, b) =>
        Math.abs(b.contribution) - Math.abs(a.contribution) ||
        (a.feature < b.feature ? -1 : a.feature > b.feature ? 1 : 0),
    );
  const total = contributions.reduce((sum, entry) => sum + entry.contribution, 0);
  return {
    margin,
    expectedMargin,
    contributions,
    additivityResidual: margin - expectedMargin - total,
    exactTrees,
    pathTrees,
  };
}
