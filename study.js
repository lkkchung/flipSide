// Deck parsing and study rules. No DOM or storage in here, so it can be
// tested with `node --test` and reused by other versions of the app.

// The session sizes offered on the start screen.
export const SESSION_SIZES = [20, 40, 80, 200];
// Share of each session set aside for weak words: priority words and words
// missed last time. 15% is 3 of 20, 6 of 40, 12 of 80 and 30 of 200.
export const WEAK_SHARE = 0.15;
export const MISSES_TO_PRIORITY = 2;
export const STREAK_TO_CLEAR = 3;

// Splits CSV text into rows of fields. Handles quoted fields that contain
// commas, line breaks and doubled quotes ("").
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;

  const endField = () => {
    row.push(field);
    field = "";
  };
  const endRow = () => {
    endField();
    if (row.some((value) => value.trim() !== "")) rows.push(row);
    row = [];
  };

  const source = text.replace(/^﻿/, "");
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (quoted) {
      if (char !== '"') field += char;
      else if (source[i + 1] === '"') {
        field += '"';
        i++;
      } else quoted = false;
    } else if (char === '"' && field.trim() === "") {
      field = "";
      quoted = true;
    } else if (char === ",") endField();
    else if (char === "\n") endRow();
    else if (char !== "\r") field += char;
  }
  endRow();
  return rows;
}

// Accepted header names for each part of a card, in lowercase.
const COLUMN_NAMES = {
  word: ["word", "korean"],
  definition: ["definition", "english definition", "english"],
  partOfSpeech: ["part of speech"],
  example: ["example", "example sentence"],
};

// Turns CSV text into cards. Columns can be in any order, and other columns
// are ignored. Rows without a word or definition are left out and reported
// in `skipped` by row number.
export function parseDeck(text) {
  const [header = [], ...rows] = parseCsv(text);
  const names = header.map((name) => name.trim().toLowerCase().replace(/[\s_]+/g, " "));
  const columns = {};
  for (const [part, accepted] of Object.entries(COLUMN_NAMES)) {
    columns[part] = names.findIndex((name) => accepted.includes(name));
  }
  for (const required of ["word", "definition"]) {
    if (columns[required] === -1) {
      throw new Error(`The deck needs a "${required}" column.`);
    }
  }

  const cards = [];
  const skipped = [];
  const ids = new Set();
  rows.forEach((row, index) => {
    const get = (part) => (row[columns[part]] ?? "").trim();
    const card = {
      word: get("word"),
      definition: get("definition"),
      partOfSpeech: get("partOfSpeech"),
      example: get("example"),
    };
    if (!card.word || !card.definition) {
      skipped.push(index + 2);
      return;
    }
    // The word identifies a card, so fixing a typo in its definition keeps
    // its tally. A repeated spelling (배: pear, boat) adds the definition.
    card.id = ids.has(card.word) ? `${card.word}|${card.definition}` : card.word;
    if (ids.has(card.id)) {
      skipped.push(index + 2);
      return;
    }
    ids.add(card.id);
    cards.push(card);
  });
  return { cards, skipped };
}

const NEW_TALLY = { right: 0, wrong: 0, misses: 0, streak: 0, priority: false };

// Returns a word's tally after one more answer.
// `right` and `wrong` are lifetime counts. `misses` counts toward priority
// and goes back to zero when the word is cleared.
export function recordAnswer(tally, isRight) {
  const next = { ...NEW_TALLY, ...tally };
  if (isRight) {
    next.right++;
    next.streak++;
    if (next.priority && next.streak >= STREAK_TO_CLEAR) {
      next.priority = false;
      next.misses = 0;
    }
  } else {
    next.wrong++;
    next.misses++;
    next.streak = 0;
    if (next.misses >= MISSES_TO_PRIORITY) next.priority = true;
  }
  return next;
}

function shuffle(items, random) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

// Picks the cards for a session of `size`:
// 1. Weak words fill the share set aside for them, priority words first and
//    then words missed last time.
// 2. New words, in deck order, fill the rest. If there are too few weak
//    words, new words take their place.
// 3. If new words run out, the remaining weak words fill in, then the words
//    already known.
// The picked cards are shuffled together, so weak words are spread through
// the session instead of all coming first.
export function pickCards(cards, progress, size = SESSION_SIZES[0], random = Math.random) {
  const priority = [];
  const missed = [];
  const unseen = [];
  const rest = [];
  for (const card of cards) {
    const tally = progress[card.id];
    if (!tally) unseen.push(card);
    else if (tally.priority) priority.push(card);
    else if (tally.streak === 0) missed.push(card);
    else rest.push(card);
  }

  const weak = [...shuffle(priority, random), ...shuffle(missed, random)];
  const weakSlots = Math.round(size * WEAK_SHARE);
  const picked = weak.slice(0, weakSlots);
  const add = (group) => picked.push(...group.slice(0, size - picked.length));
  add(unseen);
  add(weak.slice(weakSlots));
  add(shuffle(rest, random));
  return shuffle(picked, random);
}

export function summarize(cards, progress) {
  return {
    total: cards.length,
    unseen: cards.filter((card) => !progress[card.id]).length,
    priority: cards.filter((card) => progress[card.id]?.priority).length,
  };
}

// One study session: every card once, then the missed ones again until each
// has been marked right. `right` and `wrong` count first answers only.
export class Session {
  constructor(cards) {
    this.queue = [...cards];
    this.missed = [];
    this.reviewing = false;
    this.right = 0;
    this.wrong = 0;
  }

  get current() {
    return this.queue[0];
  }

  get remaining() {
    return this.queue.length;
  }

  // Returns true if this was the word's first answer in the session, which
  // is the only one that goes on its tally.
  answer(isRight) {
    const card = this.queue.shift();
    if (this.reviewing) {
      if (!isRight) this.queue.push(card);
      return false;
    }

    if (isRight) this.right++;
    else {
      this.wrong++;
      this.missed.push(card);
    }
    if (this.queue.length === 0 && this.missed.length > 0) {
      this.queue = this.missed;
      this.missed = [];
      this.reviewing = true;
    }
    return true;
  }
}
