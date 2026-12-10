# CLAUDE.md — Project Notes for AI Assistants

Simple Blackjack: a browser-based trainer for learning optimal blackjack play and light card counting.

---

## Overview

A fully static single-page blackjack trainer deployed on **GitHub Pages**. All game logic lives in vanilla JavaScript — no backend at runtime. Python is used only for dev tooling and test validation.

The goal is to teach the player:
1. **Basic strategy** — the mathematically optimal hit/stand/double/split for every hand vs dealer upcard.
2. **Card counting** — Hi-Lo system with a discreet running count display.

Not a casino game. No real money. Pure learning tool.

### Design Principle: Realism First
The app should look and feel as close to a real blackjack table as possible. Realistic card rendering, dealing animations, chip stacks, and table layout. The training aids (optimal move hint, running count) are **hidden by default** so the player experiences a realistic game — they click to reveal when they want to check themselves.

---

## Tech Stack

- **Vanilla HTML/CSS/JS** — all game logic and UI (no frameworks, no bundler)
- **No database** — all state lives in client-side JS (sessionStorage)
- **Python 3** — dev tooling only (pytest for strategy table validation, fixture generation)
- **Docker** — dev & test pipeline (dev server, Playwright, pytest)
- **Deploy** — GitHub Pages (static files from `static/`)

---

## Game Logic

### Card & Deck
- Standard 52-card deck. Shoe: 6 decks (312 cards).
- **Realistic shuffle**: the shoe is dealt through continuously — no reshuffling between hands. Reshuffle only when the cut card is reached (~75% penetration, < 78 cards remaining). Show a visual "Shuffling..." indicator when this happens, just like a real table.
- Card values: 2–10 face, J/Q/K = 10, Ace = 1 or 11.
- Cards dealt from the shoe are tracked and not reused until the next shuffle. The count carries across hands within the same shoe.

### Hand Scoring
- Soft hand: contains an Ace counted as 11 without busting.
- Blackjack: exactly 2 cards totaling 21 (Ace + 10-value).

### Payouts (realistic casino rules)
- **Blackjack**: pays 3:2 (bet 10 → win 15).
- **Regular win**: pays 1:1.
- **Insurance**: offered when dealer shows Ace, pays 2:1 (side bet of half the original).
- **Push**: bet returned.
- **Double down**: double the bet, receive exactly one more card.
- **Surrender**: forfeit half the bet (early surrender not offered — late surrender only, before dealer checks for blackjack).

### Game Flow
1. Deal 2 cards each; dealer hole card face-down.
2. If dealer shows Ace, offer insurance.
3. Player acts: Hit, Stand, Double Down, Split (if pair), Surrender (first two cards only).
4. Dealer reveals, hits on soft 17.
5. Compare totals, resolve payouts per rules above.

### Split Rules
- Split on matching rank only (not just value).
- Max 3 hands from splits.
- Split Aces: one card each, no further hits.

---

## Strategy Engine

### Basic Strategy Tables
Three lookups keyed by dealer upcard (2–A):
1. **Hard totals** (5–17): Hit / Stand / Double
2. **Soft totals** (A,2 through A,9): Hit / Stand / Double
3. **Pairs** (2,2 through A,A): Split / Hit / Stand / Double

Rules: 6-deck, dealer hits soft 17 (H17), double after split allowed, late surrender.
Hard 11 vs Ace is Double. When doubling is not allowed: Hit, except soft 18 vs 2-6 and soft 19 vs 6 (Stand).

### Best Move Hint
- The optimal action is computed but **hidden by default**.
- A small "?" button near the action buttons lets the player click to reveal the optimal move before acting.
- Once revealed: shows the recommended action (e.g. "Optimal: Stand").
- After the player acts, show ✓ Correct or ✗ Optimal was: {action} as feedback.
- Track running accuracy overall and per hand type (hard/soft/pair).

---

## Card Counting (Hi-Lo)

- **+1**: 2, 3, 4, 5, 6
- **-1**: 10, J, Q, K, A
- **0**: 7, 8, 9
- **Running count**: updated as each card is revealed.
- **True count**: running_count / decks_remaining.
- Display: small counter in top-right corner, **hidden by default** — shows as a blurred/masked value.
- Click to reveal the current running count and true count.
- Resets to hidden on the next deal so the player must track it mentally each hand.

---

## UI Layout

```
┌──────────────────────────────────────────┐
│ [chips: 1000]              [RC: +3] (◉)  │  ← top bar, count behind toggle
│                                          │
│            Dealer: [?] [K♠]              │  ← hole card face-down
│                                          │
│          Player: [A♥] [7♣]  = 18 (soft)  │  ← hand + score
│                                          │
│  [ Hit ] [ Stand ] [ Double ] [ Split ]  │  ← action buttons
│                                          │
│  [?] ✓ Correct! / ✗ Optimal: Stand       │  ← hint (click ?) + feedback
│                                          │
│  [Bet: 10] [25] [50] [100]    [ Deal ]  │  ← betting
└──────────────────────────────────────────┘
```

- Dark green felt background (`#0d5e2e`), white/gold text.
- Cards: styled divs with suit symbols (♠♥♦♣), red/black coloring.
- Face-down card: solid back pattern.

---

## Learning Progress

- **Cells**: hard 8-17 (8 = "8 or less"), soft A2-A9 and pairs, each vs dealer 2-A. That is 280 chart spots, merged into **196 cells** (68 hard, 61 soft, 67 pair). Neighbouring dealer cards merge (2-3 and 4-6, all of hard 17 vs 2-10, tens vs 2-4 and 7-A) only when the chart play AND the close-call entry are identical. Cell keys look like `hard:16:10` or `hard:12:5-6`; each cell has `cols`. Hands outside the chart (hard 18+, soft 21) are not tracked.
- **Earned mastery**: 2 correct decisions in a row with no hint earn a cell. An earned cell stays earned and never lowers the overall %. A later wrong move marks it "needs review" (heat map `!`, drilled first). Getting it right 2 times in a row again clears the review flag. A wrong move or revealed hint (Coach) resets the cell streak. "Also fine" changes nothing.
- **One open decision**: `decision.js` tracks the spot being played and the hint flag. `begin()` is idempotent. Only the action buttons call `judge()`, so auto-stands (split Aces, a bust, the dealer playing) are never scored. Do not add `recordAction` calls elsewhere.
- **Judging**: always use `Explain.evaluate(hand, upcard, action, Explain.contextFor(game))`. It returns `best | also | wrong`, the `because` line and the Why card. Do not re-implement close-call logic.
- **What earns credit**: `ev.key` is the cell a decision may score, or `null`. It is `null` when the cell's own play was not available: a Double blocked by a 3rd card or chips, a Split blocked by 3 hands or chips (the pair is judged as its hard or soft total), or a surrender spot where surrender is not offered. Such a move is still judged and shown, but it neither earns nor resets a cell.
- **Close calls** live in `static/js/closecalls.js` (`CloseCalls.TABLE`, raw `kind:row:dealer` keys). Texts are qualitative and at most two short sentences. No invented numbers. Add a unit test when you add one.
- **Surrender** is the best play (when offered, first two cards) at hard 15 vs 10/A, 16 vs 9/10/A, 17 vs A and 8,8 vs A; the table play stays "also fine" where the chart allows. `Strategy.getOptimalAction` is unchanged (no-surrender chart).
- **Drill and surrender (HUMAN DECISION, final)**: Drill keeps `canSurrender: true`, clearly labelled ("Late surrender is offered", surrender spots marked). There is no toggle. On a surrender spot the table play is "also fine" and earns no credit; only Surrender earns the cell.
- **Levels**: 1 hard 12-17 (39 cells), 2 soft (61), 3 pairs (67), 4 hard 8-and-below/9/10/11 (29), 5 count checks. Next level at 90%. Unlocks are sticky.
- **Illustrious 18**: `Strategy.ILLUSTRIOUS_18` holds 11 entries (6 decks, H17), each with direction, index, hand and upcard. #9, #11, #13, #14, #16, #17 and #18 are left out because H17 sources disagree or basic strategy already makes the play. The Coach shows a "Count play" line only through `Strategy.getDeviation`, so it agrees with the Why cards.
- **Soft 18 vs 9/10/A**: Hit only. Stand is wrong (not "also fine").
- **Storage**: `bj-learn-progress-v2` (progress; v1 progress is dropped), `bj-learn-tutorial-v1` (tutorial seen), `bj-learn-howlink-v1` (How it works link hidden). Corrupt data gives fresh progress.
- **Realism**: in Play, the hint stays hidden and progress updates in the background. Drill shows the level goals.

## Tutorial

Pure click-through. `tutorial.js` shows 5 steps (purpose, how to get value, progress bar, Drill and Summary, you are ready). The card has one short step (max two short sentences, tested), Back, Next and a small Skip. No step asks the player to deal, press Coach or tap anything, and the card holds no options. Each step draws a thin soft outline on the real area; nothing animates, so reduced motion needs no special case. Escape skips.

- **Everything else is inert while it is open.** `inert.js` (`Inert.lock(except)`) sets `inert` + `aria-hidden` on every direct child of `<body>` except the tutorial's own elements and returns a release function that restores each element exactly. Locks nest: each element keeps a count and is restored only when its last lock is released, in any order. CSS adds `[inert] { pointer-events: none }` for browsers without `inert`. New page parts must be direct children of `<body>` (or inside `#table`) to be covered.
- **Strategy chart is a modal** (`#progress-chart`, a child of `<body>`, not inside `#table`). Close with the X (48px), Escape or a tap on the backdrop (the press and the release must both land on the backdrop, so a drag that ends there does not close it). The sheet is `max-height: 90dvh` (`90vh` fallback). It inerts the page, locks page scroll (restored on close), traps Tab, and returns focus to its opener. `ProgressUI.openChart/closeChart` own this. `Tutorial.open` closes the chart first; the chart will not open while `body.tut-open`.
- **How it works** is a small link in `#page-bar` above the table, next to "Hide this link" (`bj-learn-howlink-v1` = `hidden` in localStorage). **Help** in the footer (`#help-btn`) always reopens the tutorial. While the link is hidden, "Show How it works link" (`#how-show-btn`, footer) brings it back.
- **First visit** auto-starts once. It is marked seen (`bj-learn-tutorial-v1`) as soon as it starts, so a reload does not repeat it.

## Drill Mode

Quick-fire strategy quiz, no full game:
- Random hand + dealer upcard shown.
- Player picks action, instant feedback.
- No shoe state — pure strategy memorization.
- After 50+ drills, highlight weak hand types (< 80% accuracy).

---

## Project Architecture

```
simple-blackjack/
├── static/                  # Deployed to GitHub Pages
│   ├── index.html
│   ├── css/style.css
│   └── js/
│       ├── card.js          # Card, Deck, Shoe classes
│       ├── hand.js          # Hand scoring, soft/hard detection
│       ├── game.js          # Game flow state machine
│       ├── strategy.js      # Basic strategy lookup tables
│       ├── counting.js      # Hi-Lo running/true count
│       ├── payout.js        # Bet resolution logic
│       ├── drill.js         # Drill mode logic (targets weak cells)
│       ├── progress.js      # Learning progress: cells, mastery, levels, persistence (pure)
│       ├── explain.js       # Close calls, "because" lines, evaluate() (pure)
│       ├── progress-ui.js   # Progress bar, heat map, level-up banner, Why card
│       ├── inert.js         # Inert.lock(): make the page inert behind an overlay
│       ├── tutorial.js      # Landing tutorial (click-through, page inert while open)
│       ├── ui.js            # DOM rendering, animations
│       └── app.js           # Entry point, event wiring
├── tests/
│   ├── unit/                # pytest — validates strategy tables
│   ├── js/                  # JS unit tests (Vitest or Node)
│   └── e2e/                 # Playwright E2E + visual regression
├── tools/                   # Python dev utilities
│   ├── generate_fixtures.py
│   └── serve.py
├── docker-compose.yml
├── Dockerfile
├── package.json
├── pytest.ini
└── .github/workflows/       # CI/CD
```

- All game logic in vanilla JS under `static/js/`.
- Python is dev-only: strategy table validation, fixture generation.
- All game state managed client-side; no server at runtime.
- Tests: JS unit (vitest, 406; jsdom drives the real page for feedback, Tab, tutorial, chart and link tests), pytest (7). Playwright E2E is not set up yet.

### Running Tests

```bash
# All tests via Docker
docker compose run test

# JS unit tests locally
npm test

# Python strategy validation
pytest tests/unit/

# Playwright E2E
npx playwright test
```

---

## Known Issues & Fix Plan

### Current State (as of 2026-03-19)

Phases 1–4 are implemented. The core loop (deal → hit → stand → resolve), strategy hints, and card counting all work. However, **three major areas need fixing** before moving forward:

### Issue 1: Broken Buttons — Double, Split, Surrender are Non-Functional

The Double, Split, and Surrender buttons exist in the HTML but are **permanently disabled** with no event listeners, no game logic, and no payout wiring. They are Phase 5 features that were never implemented.

**What's missing per button:**
- **Double Down**: No `double()` method in `game.js`, no event listener in `app.js`, no payout integration. Should double the bet, deal exactly one card, end the turn.
- **Split**: No `split()` method in `game.js`, no multi-hand state management, no UI for rendering split hands side-by-side. Should split matching rank only, max 3 hands, aces get one card each.
- **Surrender**: No `surrender()` method in `game.js`, no event listener. Should return half the bet, only available on first two cards (late surrender).
- **Insurance**: No button in HTML at all, no game logic. Should be offered when dealer shows Ace, side bet of half original, pays 2:1.

**Additionally missing:** Action button enable/disable logic — buttons should be conditionally enabled based on game state (e.g., double only on first two cards, split only on matching rank, surrender only before first action).

### Issue 2: UI Design Needs a Visual Overhaul

The current design is functional but flat and unpolished compared to modern browser-based blackjack games. Based on research of top blackjack web apps (Saganaki22/Blackjack, Clowerweb's Blackjack v.3, casino UI patterns on Dribbble/Behance), the following improvements are needed:

**Color & atmosphere:**
- Switch from plain dark green to a **richer felt texture** — use CSS radial gradients or a subtle noise pattern to simulate real felt instead of flat `#0d5e2e`.
- Add a **dark outer frame** around the table area (dark wood or dark gray border) to ground the felt area, like a real table edge.
- Use **neon/gold accent glows** on interactive elements (buttons, chips) — `box-shadow` with gold/amber tones on hover.

**Card rendering:**
- Cards need **drop shadows** and slight **rotation/overlap** when dealt to look like a real hand, not a flat grid.
- Add a **dealing animation** — cards should slide in from a shoe position (top-right) rather than appearing instantly.
- Face-down card should have a more detailed **card back pattern** (crosshatch or casino logo style).

**Button design:**
- Action buttons (Hit, Stand, etc.) should look like **casino chips or raised 3D buttons** — not flat rectangles. Use gradients, inner shadows, and rounded shapes.
- Disabled buttons should look clearly inactive (grayed, no hover effect) vs. active buttons which should glow/pulse subtly.
- Bet chip selectors should be **circular chip shapes** with denominations, not rectangular buttons.

**Layout & spacing:**
- Add more vertical breathing room between dealer area, player area, and controls.
- Center the table area with a **max-width container** that has the wood-frame border effect.
- Score displays should be **badge-style** (rounded pill with subtle background) rather than plain text.

**Typography:**
- Use a **casino-style font** for headers/scores (e.g., a serif or display font) while keeping sans-serif for body text.
- Increase contrast on key numbers (hand totals, bankroll) with larger font sizes and bolder weights.

**Responsiveness (currently missing entirely):**
- Add `@media` breakpoints for mobile (< 480px), tablet (480–768px), and desktop (> 768px).
- Stack card areas vertically on mobile, reduce card sizes, make buttons full-width.
- Touch targets must be at least 44px for mobile.

### Issue 3: CSS Bug in Strategy Area

In `style.css`, `#strategy-area` has `display: none` on line 203 immediately overridden by `display: flex` on line 205. The `display: none` is dead code. The visibility toggling should be handled purely by JS (which it already is in `ui.js`), so the `display: none` line should be removed.

---

## Fix Sequence

These fixes should be done in this order:

1. **Fix the CSS bug** — trivial, do first.
2. **UI visual overhaul** — redesign CSS and HTML structure using the design principles above. This is Phase 7 work pulled forward because the current design undermines the "Realism First" principle.
3. **Implement Double/Split/Surrender/Insurance** — Phase 5 from the PRD. Requires game logic, event wiring, button state management, payout integration, and UI for split hands.
4. **Add responsive design** — media queries, mobile layout, touch targets.
5. **Test everything** — update Playwright E2E tests and visual regression baselines.
