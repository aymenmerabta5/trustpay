import { describe, expect, test } from "bun:test";
import {
  foldText,
  indexTerms,
  queryTerms,
  tokenizeForLexical,
} from "../../src/retrieval/domain/tokenize";

describe("tokenize", () => {
  test("folds latin accents and case", () => {
    expect(foldText("Remboursement Échoué")).toBe("remboursement echoue");
  });

  test("folds arabic diacritics and alef variants", () => {
    expect(foldText("إِسْتِرْدَاد")).toBe("استرداد");
    expect(foldText("أحمد")).toBe("احمد");
  });

  test("keeps numbers and drops one-letter words", () => {
    expect(tokenizeForLexical("IBAN FR76 3000 a 4")).toEqual(["iban", "fr76", "3000", "4"]);
  });

  test("query terms dedupe and remove stopwords", () => {
    expect(queryTerms("How do I dispute a dispute for the card?")).toEqual(["dispute", "card"]);
  });

  test("index terms keep duplicates for term frequency", () => {
    expect(indexTerms("card card payment")).toEqual(["card", "card", "payment"]);
  });
});
