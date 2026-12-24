import { SESSION_SIZES, Session, parseDeck, pickCards, recordAnswer, summarize } from "./study.js";

const DECK = { name: "Korean Vocabulary", file: "deck.csv", lang: "ko" };
// GitHub Pages projects under one username share storage, hence the prefix.
const STORAGE_KEY = "flipside:progress";
// Ignores the second tap of a double tap: on Flip Card it would otherwise
// land on ✗ or ✓, and on Start Over it would land on a session size.
const DOUBLE_TAP_MS = 300;

const app = document.querySelector("#app");
let cards = [];
let progress = loadProgress();
let session = null;
let flippedAt = null; // When the current card was flipped, or null if it wasn't.
let startShownAt = 0;

// Storage. If the browser blocks it, the app still works for one visit.

function loadProgress() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) ?? {};
  } catch {
    return {};
  }
}

function saveProgress() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch (error) {
    console.warn("Progress could not be saved.", error);
  }
}

// Building blocks

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function button(label, onclick, name) {
  const node = el("button", { type: "button", onclick }, label);
  if (name) node.setAttribute("aria-label", name);
  return node;
}

function face(className, ...children) {
  return el("section", { className: `face ${className}`, tabIndex: -1 }, ...children);
}

function field(label, value, props = {}) {
  return el("div", { className: "field" }, el("h2", {}, label), el("p", props, String(value)));
}

function score(icon, count, name) {
  return el(
    "div",
    { className: "score" },
    el("span", { className: "icon", ariaHidden: "true" }, icon),
    el("span", { className: "visually-hidden" }, `${name}:`),
    el("span", { className: "number" }, String(count)),
  );
}

function show(content, focusTarget) {
  app.replaceChildren(el("div", { className: "scene" }, content));
  focusTarget?.focus({ preventScroll: true });
}

// Shrinks a long word until it fits the width of the card.
function fitWord(node) {
  let size = parseFloat(getComputedStyle(node).fontSize);
  node.style.whiteSpace = "nowrap";
  while (node.scrollWidth > node.clientWidth && size > 24) {
    size -= 2;
    node.style.fontSize = `${size}px`;
  }
  node.style.whiteSpace = "";
}

// Screens

function showStart() {
  session = null;
  const { total, priority } = summarize(cards, progress);
  const content = [
    el("h1", { className: "title" }, "Flipside"),
    field("Deck", DECK.name),
    field("Words", total, { className: "number" }),
  ];
  if (priority > 0) content.push(field("Priority", priority, { className: "number" }));

  const sizes = el(
    "div",
    { className: "field" },
    el("h2", { id: "sizes-label" }, "How many cards?"),
    el("div", { className: "sizes" }, ...SESSION_SIZES.map((size) => button(String(size), () => startSession(size)))),
  );
  sizes.setAttribute("role", "group");
  sizes.setAttribute("aria-labelledby", "sizes-label");

  show(face("", ...content, sizes));
  startShownAt = performance.now();
}

function startSession(size) {
  if (performance.now() - startShownAt < DOUBLE_TAP_MS) return;
  session = new Session(pickCards(cards, progress, size));
  showCard();
}

function showCard() {
  const { current, remaining, reviewing } = session;
  flippedAt = null;

  const counter = () =>
    el("p", { className: "counter" }, `${reviewing ? "Review · " : ""}${remaining} left`);
  const word = () => el("h1", { className: "word", lang: DECK.lang }, current.word);
  // Each face has its own copy, because only the side facing up can be used.
  const quitButton = () => {
    const node = button("Quit", (event) => {
      event.stopPropagation(); // A tap anywhere else on the front flips the card.
      quit();
    });
    node.className = "quit";
    return node;
  };

  const frontWord = word();
  const flipButton = button("Flip Card", flip);
  const prompt = el("div", { className: "prompt" }, frontWord);
  if (current.example) prompt.append(el("p", { lang: DECK.lang }, current.example));
  const front = face("front", counter(), quitButton(), prompt, flipButton);
  front.onclick = flip;

  const back = face("back", counter(), quitButton(), word(), field("Definition", current.definition));
  if (current.partOfSpeech) back.append(field("Part of Speech", current.partOfSpeech));
  if (current.example) back.append(field("Example Sentence", current.example, { lang: DECK.lang }));
  back.append(
    el(
      "div",
      { className: "buttons" },
      button("✗", () => answer(false), "I didn't know it"),
      button("✓", () => answer(true), "I knew it"),
    ),
  );
  back.inert = true;

  show(el("div", { className: "card" }, front, back), flipButton);
  fitWord(frontWord);
}

function flip() {
  if (flippedAt !== null) return;
  flippedAt = performance.now();
  const card = app.querySelector(".card");
  const [front, back] = card.children;
  card.classList.add("flipped");
  front.inert = true;
  back.inert = false;
  back.focus({ preventScroll: true });
}

function answer(isRight) {
  if (flippedAt === null || performance.now() - flippedAt < DOUBLE_TAP_MS) return;
  const { id } = session.current;
  if (session.answer(isRight)) {
    progress[id] = recordAnswer(progress[id], isRight);
    saveProgress();
  }
  if (session.current) showCard();
  else showResults();
}

// Ends the session early. Answers so far are already saved.
function quit() {
  if (session) showResults();
}

function showResults() {
  const { right, wrong } = session;
  session = null;
  const startOver = button("Start Over", showStart);
  show(
    face(
      "",
      el("h1", { className: "visually-hidden" }, "Session results"),
      field("Remaining", summarize(cards, progress).unseen, { className: "number" }),
      el("div", { className: "scores" }, score("✓", right, "Right"), score("✗", wrong, "Wrong")),
      startOver,
    ),
    startOver,
  );
}

function showError(message) {
  const content = face("", el("h1", { className: "title" }, "Flipside"), el("p", {}, message), button("Try Again", load));
  content.setAttribute("role", "alert");
  show(content);
}

// Keyboard: Space or Enter flips, left arrow is ✗, right arrow is ✓ and
// Escape quits.

document.addEventListener("keydown", (event) => {
  if (!session || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
  const onButton = event.target instanceof HTMLButtonElement;
  if ((event.key === " " || event.key === "Enter") && flippedAt === null && !onButton) {
    event.preventDefault();
    flip();
  } else if (event.key === "ArrowLeft") answer(false);
  else if (event.key === "ArrowRight") answer(true);
  else if (event.key === "Escape") quit();
});

async function load() {
  try {
    const response = await fetch(DECK.file, { cache: "no-cache" });
    if (!response.ok) throw new Error(`${DECK.file} returned ${response.status}`);
    const deck = parseDeck(await response.text());
    if (deck.skipped.length > 0) {
      console.warn(`Skipped incomplete or duplicate rows in ${DECK.file}:`, deck.skipped.join(", "));
    }
    if (deck.cards.length === 0) throw new Error(`${DECK.file} has no cards`);
    cards = deck.cards;
  } catch (error) {
    console.error(error);
    showError("The deck couldn't be loaded.");
    return;
  }
  showStart();
}

load();
