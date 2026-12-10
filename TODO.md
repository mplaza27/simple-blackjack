# TODO — Simple Blackjack Trainer

Tracks remaining work aligned with the PRD. Updated 2026-03-19.

---

## Completed

### Phase 5A: CSS Bug Fix & Visual Overhaul
- [x] Fix CSS bug: remove dead `display: none` on `#strategy-area`
- [x] Redesign to retro pixel aesthetic (Press Start 2P font, pixel borders, dark navy palette)
- [x] Card dealing animation from shoe position (top-right)
- [x] Card back pattern (checkerboard conic gradient)
- [x] Action buttons: retro pixel style with box-shadow press effects
- [x] Bet chips: square retro buttons with color coding
- [x] Disabled buttons: clearly muted/inactive
- [x] Score displays: gold accent inline text
- [x] Shoe visual element in top-right corner

### Phase 5B: Advanced Actions
- [x] **Double Down** — `game.js` double() method, UI enable/disable on first 2 cards, animated card + dealer play
- [x] **Split** — multi-hand support, side-by-side rendering, max 3 hands, split Aces auto-stand, per-hand resolution
- [x] **Insurance** — INSURANCE state, prompt when dealer shows Ace, side bet of half original, pays 2:1 if dealer BJ
- [x] **Surrender** — late surrender on first 2 cards, returns half bet
- [x] **Button state management** — conditional enable/disable based on game state, cards, bankroll

### Phase 6: Drill Mode
- [x] `drill.js`: random hand + dealer upcard generator (40% hard, 30% soft, 30% pair)
- [x] Instant correct/wrong feedback against strategy table
- [x] No shoe state — pure strategy memorization
- [x] After 50+ drills, highlight weak hand types (< 80% accuracy)
- [x] Separate UI view/mode toggled from main game

### Strategy & Learning Features
- [x] Basic strategy engine (6-deck, H17, DAS) with correct tables
- [x] Hi-Lo card counting with RC/TC display
- [x] Illustrious 18 deviations with true count thresholds
- [x] Coach popup: contextual advice, frequency breakdown, deviations, EV display
- [x] Session summary: misplayed hands grouped by type
- [x] Count quiz every 5-8 hands
- [x] Close-call detection (50/50 hands counted as correct)
- [x] Move-by-move feedback with breakdown
- [x] Approximate EV display per action in coach

### Deployment
- [x] GitHub Actions CI/CD pipeline (deploy static/ to GitHub Pages)
- [x] Deployed to mplaza27.github.io/simple-blackjack

---

### Phase 8: Learning Progress
- [x] Pure progress logic (`progress.js`): cells, mastery, streaks, levels, persistence with corruption handling
- [x] Progress bar, rank, streak, heat map, level list, level-up banner, reset with confirm
- [x] Close calls with "Also fine" and Why cards (`explain.js`), one-line "because" per decision
- [x] Drill targets weak cells of unlocked levels, shows level goals, has Surrender
- [x] Landing tutorial (`tutorial.js`), "How it works" button, first-visit memory
- [x] Fix hard 11 vs A (H17 = Double); Stand fallback for soft 18/19 when doubling is not allowed
- [x] Unit tests: progress, explain, tutorial

### Phase 8 fix round 1
- [x] Earned mastery (stays earned, needs-review flag, re-earn), threshold 2 in a row
- [x] 196 cells: merged dealer groups, `bj-learn-progress-v2`
- [x] Illustrious 18 corrected (11 entries) and tested per entry; Coach agrees with the Why cards
- [x] Decision tracker (`decision.js`): one source of truth, hint flag cannot be cleared by a redraw
- [x] Tutorial glow ring never hidden behind the card on phones; not `aria-modal`
- [x] Soft 18 vs 9/10/A fixed; 8,8 vs A surrender; chips reason; 7 dealer wording
- [ ] Playwright E2E for the tutorial and the play flow (no e2e config yet)

### Phase 8 fix round 3
- [x] Doubling blocked by chips or a 3rd card, an unavailable Split, and a surrender spot without surrender: the decision is judged but credits no cell (`ev.key` is null)
- [x] Split: `Explain.contextFor` has `canSplit`, shared with the Split button
- [x] Hit that busts into the next split hand resets the move number and feedback
- [x] Coach: no count play or frequency line when Surrender is best; frequency line labelled; 5,5 gets the hard 10 count deviations
- [x] Drill shows the rules in force and marks surrender spots
- [x] Tutorial step 5 says "finish this hand" when its target is hidden

## Remaining

### Polish
- [ ] Add responsive layout: `@media` breakpoints for mobile (<480px), tablet (480-768px), desktop
- [ ] Ensure touch targets >= 44px on mobile
- [ ] Sound effects (8-bit card deal, win/lose)
- [ ] Chip stack visual for bankroll
- [ ] Shuffling indicator animation
- [ ] localStorage for persisting accuracy stats across sessions (learning progress is done)

### Testing
- [ ] JS unit tests for split/insurance/surrender/drill
- [ ] Playwright E2E for advanced actions
- [ ] Playwright E2E for drill mode
- [ ] Playwright E2E for tutorial and progress bar (only a manual browser smoke test was done)
- [x] Review `ILLUSTRIOUS_18` data (done: 11 kept entries, one test each; #9, #11, #13, #14, #16, #17, #18 removed)
- [ ] Mobile viewport E2E test
- [ ] Cross-browser testing
- [ ] Visual regression baselines
