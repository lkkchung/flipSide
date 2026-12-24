# Flipside

A minimalist, free flashcard web app for phones. Each deck is a CSV file. The first deck is Korean vocabulary.

**Status:** version one has been live at https://lkkchung.github.io/flipSide/ since 19 December 2026. Tested in Chrome at phone sizes, but not yet on a real phone or in Safari.

## Why it exists

- **Who it's for:** its creator, and anyone who likes this take on flashcards.
- **What makes it different:**
  - Simpler than existing flashcard apps, with a minimalist design
  - Decks come from a plain CSV file that is easy to make and edit
  - Cheaper than the alternatives: free to use and free to host

## How it works

1. Open the app and see the deck name and word count. Under "How many cards?", tap **20**, **40**, **80** or **200** to start.
2. See a word and an example sentence. Tap **Flip Card**.
3. See the definition, part of speech and the example sentence again.
4. Tap ✓ if you knew it or ✗ if you didn't. The next card appears.
5. After the last card, the words you missed come back for review.
6. See your results. Tap **Start Over** to go back to the start screen.

You can tap **Quit** at the top of the card at any time. It ends the session and shows your score so far. Answers given before quitting are kept.

## Version one

1. **Deck from one CSV**, supplied with the app and loaded automatically
2. **Flip card:** word and example sentence on the front, details on the back
3. **✓ / ✗ marking**, with a small "remaining" counter on the card
4. **End-of-session review:** missed words repeat until each one is marked right
5. **Tally per word:** right and wrong counts, saved on the device
6. **Priority words:** 15% of every session is kept for words missed often or missed last time
7. **Results screen** at the end of the session, instead of after every card
8. **Start screen:** deck name, word count, and a choice of 20, 40, 80 or 200 cards
9. **Quit:** ends a session early and shows the score so far

## Later

- Let users upload their own CSV. The file can stay on their device, so no server is needed.
- Multiple decks
- Korean audio
- Reverse mode (English to Korean)
- Add to home screen and offline use
- **Playdate version,** after the web version. A separate app in Lua, using Panic's free SDK:
  - Reuses `deck.csv`, the study rules and the screen flow
  - Needs its own layout: 400 × 240, black and white only
  - Crank flips the card; Ⓐ for right, Ⓑ for wrong
  - Needs a Korean bitmap font, converted from an openly licensed one
  - Progress is saved on the Playdate and does not sync with the web version
  - Sideloaded through play.date or over USB

## Not planned for now

Accounts, syncing between devices, social features, editing cards inside the app.

## Study rules

- A session is **20, 40, 80 or 200 cards**, chosen on the start screen, or the whole deck if it has fewer.
- **15% of each session is kept for weak words:** 3 of 20, 6 of 40, 12 of 80, 30 of 200. Weak words are:
  1. Priority words, which get those places first
  2. Words missed last time
- **The other 85% is new words,** in deck order (most common first).
- If there are fewer weak words than places, new words fill the gap. If new words run out, the remaining weak words fill in, then words already known.
- The chosen cards are shuffled together, so weak words are spread through the session.
- A word becomes **priority after two misses**. It stops being priority after **three right answers in a row**, and its miss count toward priority starts again from zero.
- Only the first answer for a word in each session counts toward its tally. Review answers don't, so repeating a word can't inflate its score.
- On the results screen, "Remaining" is the number of words in the deck not studied yet.

## Deck format

`deck.csv` holds 1,000 Korean words ranked by frequency:

```csv
Rank,Korean,Part of speech,English definition,Example sentence
998,고기,noun,meat,고기를 구워 먹어요.
```

| Card part | Accepted column names | Required |
|---|---|---|
| Word | `Korean`, `Word` | Yes |
| Definition | `English definition`, `Definition`, `English` | Yes |
| Part of speech | `Part of speech` | No |
| Example | `Example sentence`, `Example` | No |

- Columns can be in any order, and capital letters don't matter. Other columns, such as `Rank`, are ignored.
- Keep the rows in the order new words should be learned.
- Save as **UTF-8**, or Korean text may be garbled. In Excel, choose "CSV UTF-8".
- Put quotes around any value that contains a comma.
- If an optional field is empty, its section is hidden on the card.
- Words that share a spelling (있다, 배) each get their own tally. The first is identified by its word, later ones by word and definition, so editing those definitions or changing their order can reset or mix up their tallies.
- Rows without a word or definition, and exact duplicates, are skipped and listed in the browser console.

## Design

Source: the Figma file "Ship Every Week", page "Flashcard". That file also holds sketches for other, unrelated app ideas.

### Screens in Figma

| Frame | Node | Shows |
|---|---|---|
| iPhone 16 - 1 | `1:3` | Front: the word and Flip Card |
| iPhone 16 - 2 | `1:26` | Back: word, definition, part of speech, example, ✗ and ✓ |
| iPhone 16 - 3 | `1:69` | Progress: remaining, right and wrong counts, Next |

Built without a Figma design: start screen, on-card counter, Quit, review round.

### Values from Figma

| Element | Value |
|---|---|
| Frame | 393 × 852, white |
| Card | 325 × 509, `#f3f3f3`, radius 40, padding 60 top and bottom, 50 left and right |
| Word, front | Inter Bold 54, `#00c839` |
| Word, back | Inter Bold 32, `#00c839` |
| Labels | Inter Black 12, uppercase, black |
| Body text | Inter Regular 16, black |
| Label to text gap | 5 |
| Button | Black, radius 23, padding 4 × 20, Inter Regular 16, white |
| Gap between ✗ and ✓ | 26 |
| Score circles | 100 × 100, white, 24 apart; icon Inter Black 24, number Inter Regular 32 |

The layers named "spacer" are empty and only there for spacing. They are not dividers.

### Changes from Figma

- **Example sentence on the front too,** under the word, without a label. It gives context, which helps with words that share a spelling. In Figma the front has only the word.
- **Bigger buttons:** at least 44px tall. They are 27px in Figma, which is small for touch.
- **Darker green:** `#009e2d` instead of `#00c839`. Contrast on the card goes from 2.0:1 to 3.2:1; the accessibility minimum for large text is 3:1.
- **Korean font:** Inter has no Korean letters, so Korean text uses the fonts built into phones and computers (Apple SD Gothic Neo, Noto Sans KR, Malgun Gothic).
- **Flexible card size,** so it fits phones smaller than the iPhone 16.
- **"Start Over" instead of "Next"** on the results screen, because it goes back to the start screen.

## Code

Plain HTML, CSS and JavaScript. No framework, no build step, no server.

| File | What it does |
|---|---|
| `index.html`, `style.css` | Page and styles |
| `app.js` | Screens, card flip, keyboard, saving progress |
| `study.js` | CSV reading and study rules. No browser code, so it can be tested on its own |
| `deck.csv` | The words |
| `fonts/` | Inter, cut down to the characters needed, with its license |
| `tests/` | Tests for `study.js` |

- **Run it:** `python -m http.server 8765`, then open http://localhost:8765. Opening `index.html` directly won't work, because browsers block it from loading the CSV.
- **Test it:** `node --test`
- **Keyboard:** Space or Enter flips, ← is ✗, → is ✓, Esc quits.
- Progress is saved in the browser's `localStorage` under `flipside:progress`. The prefix matters, because every GitHub Pages project under the same username shares one storage area.
- The flip animation is off for people who have reduced motion turned on.

## Hosting

- **Code:** https://github.com/lkkchung/flipSide (public)
- **Live app:** https://lkkchung.github.io/flipSide/, on GitHub Pages from the `main` branch. It updates about a minute after each push.
- here.now was considered. GitHub Pages was chosen because the code is on GitHub anyway and no second service is needed.

## Known limits

- **Progress stays in one browser.** Clearing browser data erases it. Safari on iPhone can also clear it after about a week without a visit, unless the app was added to the home screen.
- **Progress is tied to the web address.** Changing the repo name, host or domain later resets everyone's tallies.
- **The repo and deck are public.** Only include words and examples that are fine to share.

## Open questions

1. Keep `flipSide` as the repo name, or change it to lowercase `flipside` so the address is easier to type? The app is live now, so a rename changes its address and resets saved progress for anyone who has used it. The sooner it's decided, the fewer people that affects.
2. 53 words appear more than once with different meanings, and the front of the card doesn't label which one is meant. The example sentence on the front now gives context. Is that enough, or should those cards also show the part of speech?
3. **Missed words pile up at 15%.** The weak-word places fill up faster than they empty, and the extra words wait until all the new words are used up. A simulation of 30 sessions of 20 cards, assuming weak words are answered right 60% of the time:

   | Share for weak words | Misses 10% of new words | Misses 25% | Misses 40% |
   |---|---|---|---|
   | 15% (current) | 40 waiting | 113 waiting | 183 waiting |
   | 35% | 10 waiting | 47 waiting | 121 waiting |
   | 50% | 5 waiting | 26 waiting | 46 waiting |

   Options: raise the share, or let weak words take more than 15% when many are waiting.
