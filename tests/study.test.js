// Run from the project folder with: node --test

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { SESSION_SIZES, Session, parseCsv, parseDeck, pickCards, recordAnswer, summarize } from "../study.js";

const answers = (...results) => results.reduce(recordAnswer, undefined);
const cardsNamed = (...ids) => ids.map((id) => ({ id }));
const numbered = (prefix, count) => Array.from({ length: count }, (_, i) => `${prefix}${i}`);
const pickIds = (...args) => pickCards(...args).map((card) => card.id);
const startingWith = (ids, prefix) => ids.filter((id) => id.startsWith(prefix));

test("parseCsv handles quotes, commas, line breaks, BOM and blank lines", () => {
  const text = '﻿a,b\r\n"one, two","say ""hi"""\r\n\r\n"line\nbreak",last';
  assert.deepEqual(parseCsv(text), [
    ["a", "b"],
    ["one, two", 'say "hi"'],
    ["line\nbreak", "last"],
  ]);
});

test("parseDeck accepts columns in any order and missing optional ones", () => {
  const { cards } = parseDeck("Definition,Word\nprogress,발전\n");
  assert.deepEqual(cards, [
    { id: "발전", word: "발전", definition: "progress", partOfSpeech: "", example: "" },
  ]);
});

test("parseDeck accepts the column names used in deck.csv and ignores others", () => {
  const { cards } = parseDeck(
    "Rank,Korean,Part of speech,English definition,Example sentence\n998,고기,noun,meat,고기를 구워 먹어요.\n",
  );
  assert.deepEqual(cards, [
    { id: "고기", word: "고기", definition: "meat", partOfSpeech: "noun", example: "고기를 구워 먹어요." },
  ]);
});

test("parseDeck skips incomplete and duplicate rows and reports them", () => {
  const { cards, skipped } = parseDeck("word,definition\n발전,progress\n,orphan\n문화,\n발전,progress\n발전,progress\n");
  assert.deepEqual(cards.map((card) => card.id), ["발전", "발전|progress"]);
  assert.deepEqual(skipped, [3, 4, 6]);
});

test("parseDeck keeps words that share a spelling apart", () => {
  const { cards } = parseDeck("word,definition\n배,pear\n배,boat\n배,stomach\n");
  assert.deepEqual(cards.map((card) => card.id), ["배", "배|boat", "배|stomach"]);
});

test("parseDeck rejects a deck without the required columns", () => {
  assert.throws(() => parseDeck("word,example\n발전,hi\n"), /definition/);
  assert.throws(() => parseDeck(""), /word/);
});

test("the included deck is valid", () => {
  const { cards, skipped } = parseDeck(readFileSync(new URL("../deck.csv", import.meta.url), "utf8"));
  assert.ok(cards.length > 0);
  assert.deepEqual(skipped, []);
});

test("a word becomes priority after two misses, even with a right answer between", () => {
  assert.equal(answers(false).priority, false);
  assert.equal(answers(false, true, false).priority, true);
});

test("three right in a row clears priority and restarts the miss count", () => {
  assert.equal(answers(false, false, true, true).priority, true);
  assert.equal(answers(false, false, true, true, false, true).priority, true);

  const cleared = answers(false, false, true, true, true);
  assert.deepEqual(cleared, { right: 3, wrong: 2, misses: 0, streak: 3, priority: false });
  assert.equal(recordAnswer(cleared, false).priority, false);
});

test("each session size sets aside 15% for weak words and fills the rest with new ones", () => {
  const cards = cardsNamed(...numbered("new", 300), ...numbered("hard", 40));
  const progress = Object.fromEntries(numbered("hard", 40).map((id) => [id, answers(false, false)]));
  const weakSlots = { 20: 3, 40: 6, 80: 12, 200: 30 };
  assert.deepEqual(SESSION_SIZES.map(String), Object.keys(weakSlots));

  for (const size of SESSION_SIZES) {
    const picked = pickIds(cards, progress, size);
    assert.equal(picked.length, size);
    assert.equal(startingWith(picked, "hard").length, weakSlots[size]);
    assert.deepEqual(
      new Set(startingWith(picked, "new")),
      new Set(numbered("new", size - weakSlots[size])),
      "new words come in deck order",
    );
  }
});

test("priority words take the weak slots before words missed last time", () => {
  const progress = { p0: answers(false, false), m0: answers(false), m1: answers(false), m2: answers(false) };
  const picked = pickIds(cardsNamed("m0", "m1", "m2", "p0", ...numbered("new", 50)), progress, 20);
  assert.ok(picked.includes("p0"));
  assert.equal(startingWith(picked, "m").length, 2);
  assert.equal(startingWith(picked, "new").length, 17);
});

test("with few weak words, new words fill their place", () => {
  const picked = pickIds(cardsNamed("m0", ...numbered("new", 50)), { m0: answers(false) }, 20);
  assert.deepEqual(new Set(picked), new Set(["m0", ...numbered("new", 19)]));
});

test("when new words run out, the other weak words fill in, then known words", () => {
  const progress = {};
  for (const id of numbered("hard", 10)) progress[id] = answers(false, false);
  for (const id of numbered("known", 10)) progress[id] = answers(true);
  const cards = cardsNamed(...numbered("known", 10), ...numbered("new", 5), ...numbered("hard", 10));

  const picked = pickIds(cards, progress, 20);
  assert.equal(picked.length, 20);
  assert.equal(startingWith(picked, "hard").length, 10);
  assert.equal(startingWith(picked, "new").length, 5);
  assert.equal(startingWith(picked, "known").length, 5);
});

test("a session larger than the deck uses the whole deck once", () => {
  const cards = cardsNamed(...numbered("w", 5));
  assert.deepEqual(new Set(pickIds(cards, {}, 200)), new Set(numbered("w", 5)));
  assert.equal(pickCards(cards, {}, 200).length, 5);
});

test("a word missed in two sessions becomes priority, even in a long deck", () => {
  const cards = cardsNamed(...Array.from({ length: 1000 }, (_, i) => `w${i}`));
  const progress = {};
  for (let round = 0; round < 2; round++) {
    const session = new Session(pickCards(cards, progress));
    while (session.current && !session.reviewing) {
      const { id } = session.current;
      session.answer(id !== "w0");
      progress[id] = recordAnswer(progress[id], id !== "w0");
    }
  }
  assert.equal(progress.w0.priority, true);
  assert.equal(Object.keys(progress).length, 39);
});

test("summarize counts unseen and priority words", () => {
  const progress = { a: answers(true), b: answers(false, false) };
  assert.deepEqual(summarize(cardsNamed("a", "b", "c"), progress), { total: 3, unseen: 1, priority: 1 });
});

test("missed cards repeat until right, and only first answers count", () => {
  const session = new Session(cardsNamed("a", "b", "c"));
  assert.equal(session.answer(false), true);
  assert.equal(session.answer(true), true);
  assert.equal(session.answer(false), true);

  assert.equal(session.reviewing, true);
  assert.equal(session.current.id, "a");
  assert.equal(session.answer(false), false);
  assert.equal(session.current.id, "c");
  session.answer(true);
  assert.equal(session.current.id, "a");
  session.answer(true);

  assert.equal(session.current, undefined);
  assert.deepEqual([session.right, session.wrong], [1, 2]);
});

test("a session with no misses has no review", () => {
  const session = new Session(cardsNamed("a"));
  session.answer(true);
  assert.equal(session.current, undefined);
  assert.equal(session.reviewing, false);
});
