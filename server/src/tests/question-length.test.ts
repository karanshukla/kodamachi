import assert from "node:assert";
import { test, describe } from "bun:test";

import * as question from "../space-lexicon/app/kodamachi/inbox/question";
import {
  fitsQuestionRecord,
  MAX_QUESTION_BYTES,
  shortenToQuestionRecord,
} from "../lib/question-length";

const lexiconAccepts = (message: string) =>
  question.$matches(question.$build({ message, createdAt: "2026-09-01T00:00:00.000Z" }));

describe("question length", () => {
  test("matches the question lexicon's limit", () => {
    for (const message of ["x".repeat(500), "x".repeat(501), "質".repeat(166), "質".repeat(167)]) {
      assert.strictEqual(fitsQuestionRecord(message), lexiconAccepts(message));
    }
  });

  test("leaves a question that fits alone", () => {
    const message = "x".repeat(MAX_QUESTION_BYTES);
    assert.strictEqual(shortenToQuestionRecord(message), message);
  });

  test("never splits a character", () => {
    for (const char of ["x", "é", "質", "🦋"]) {
      for (const lead of ["", "a", "ab", "abc"]) {
        const shortened = shortenToQuestionRecord(lead + char.repeat(501));
        assert.ok(lexiconAccepts(shortened));
        assert.ok(!shortened.includes("\uFFFD"));
        assert.ok(shortened.endsWith(`${char}…`));
      }
    }
  });
});
