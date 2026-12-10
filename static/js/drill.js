/**
 * Drill Mode — quick-fire strategy quiz.
 * Random hand + dealer upcard, player picks action, instant feedback.
 * No shoe state — pure strategy memorization.
 */

// Import dependencies when running in Node/Vitest
if (typeof require !== 'undefined') {
    if (typeof Card === 'undefined') globalThis.Card = require('./card.js').Card;
    if (typeof Hand === 'undefined') globalThis.Hand = require('./hand.js').Hand;
    if (typeof Strategy === 'undefined') {
        const strat = require('./strategy.js');
        globalThis.Strategy = strat.Strategy;
    }
    if (typeof Progress === 'undefined') globalThis.Progress = require('./progress.js').Progress;
    if (typeof Explain === 'undefined') globalThis.Explain = require('./explain.js').Explain;
}

class DrillMode {
    constructor() {
        this.active = false;
        this.currentHand = null;
        this.currentDealerUpcard = null;
        this.currentOptimal = null;
        this.currentHandType = null;
        this.stats = {
            total: 0,
            correct: 0,
            byType: {
                hard: { total: 0, correct: 0 },
                soft: { total: 0, correct: 0 },
                pair: { total: 0, correct: 0 },
            },
        };
        this.history = []; // last N drills for weak spot detection
    }

    start(progressState) {
        this.active = true;
        this.generateHand(progressState);
    }

    stop() {
        this.active = false;
        this.currentHand = null;
        this.currentDealerUpcard = null;
        this.currentOptimal = null;
    }

    /**
     * Build the next drill hand. With a progress state it targets weak cells
     * of unlocked levels; without one it is fully random.
     */
    generateHand(progressState, rng) {
        if (progressState) {
            const cell = Progress.pickDrillCell(progressState, rng);
            this.generateForCell(cell, rng);
            return;
        }
        this.generateRandomHand();
    }

    /**
     * Build a hand + dealer upcard that lands on the given strategy cell.
     * A merged cell covers several dealer upcards, so one is picked from cell.cols.
     */
    generateForCell(cell, rng) {
        const random = rng || Math.random;
        const SUITS = ['\u2660', '\u2665', '\u2666', '\u2663'];
        const pick = (list) => list[Math.floor(random() * list.length)];
        const tens = ['10', 'J', 'Q', 'K'];
        const rankOf = (v) => (v === 10 ? pick(tens) : String(v));
        const hand = new Hand();

        if (cell.kind === 'hard') {
            const total = cell.row === 8 ? pick([5, 6, 7, 8]) : cell.row;
            const options = [];
            for (let r1 = 2; r1 <= 10; r1++) {
                const r2 = total - r1;
                if (r2 >= 2 && r2 <= 10 && r1 !== r2) options.push(r1);
            }
            const r1 = pick(options);
            hand.addCard(new Card(rankOf(r1), pick(SUITS)));
            hand.addCard(new Card(rankOf(total - r1), pick(SUITS)));
            this.currentHandType = 'hard';
        } else if (cell.kind === 'soft') {
            hand.addCard(new Card('A', pick(SUITS)));
            hand.addCard(new Card(String(cell.row), pick(SUITS)));
            this.currentHandType = 'soft';
        } else {
            const rank = cell.row === '10' ? pick(tens) : cell.row;
            hand.addCard(new Card(rank, SUITS[0]));
            hand.addCard(new Card(rank, SUITS[1]));
            this.currentHandType = 'pair';
        }

        const col = pick(cell.cols);
        const dealerRank = col === '10' ? pick(tens) : col;
        this.currentDealerUpcard = new Card(dealerRank, pick(SUITS));
        this.currentHand = hand;
        this.currentOptimal = Strategy.getOptimalAction(hand, this.currentDealerUpcard);
    }

    generateRandomHand() {
        const SUITS = ['\u2660', '\u2665', '\u2666', '\u2663'];
        const randomSuit = () => SUITS[Math.floor(Math.random() * 4)];
        const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];

        // Decide hand type: 40% hard, 30% soft, 30% pair
        const roll = Math.random();
        const hand = new Hand();

        if (roll < 0.40) {
            // Hard hand (5-17)
            const target = 5 + Math.floor(Math.random() * 13); // 5-17
            let r1 = Math.min(target - 2, 10);
            let r2 = target - r1;
            if (r2 > 10) { r1 = 10; r2 = target - 10; }
            if (r2 < 2) { r2 = 2; r1 = target - 2; }
            const rank1 = r1 === 10 ? (['10', 'J', 'Q', 'K'][Math.floor(Math.random() * 4)]) : String(r1);
            const rank2 = r2 === 10 ? (['10', 'J', 'Q', 'K'][Math.floor(Math.random() * 4)]) : String(r2);
            hand.addCard(new Card(rank1, randomSuit()));
            hand.addCard(new Card(rank2, randomSuit()));
            this.currentHandType = 'hard';
        } else if (roll < 0.70) {
            // Soft hand (A + 2-9)
            const otherValue = 2 + Math.floor(Math.random() * 8); // 2-9
            const otherRank = String(otherValue);
            hand.addCard(new Card('A', randomSuit()));
            hand.addCard(new Card(otherRank, randomSuit()));
            this.currentHandType = 'soft';
        } else {
            // Pair
            const pairRank = RANKS[Math.floor(Math.random() * RANKS.length)];
            hand.addCard(new Card(pairRank, randomSuit()));
            hand.addCard(new Card(pairRank, SUITS[(SUITS.indexOf(hand.cards[0].suit) + 1) % 4]));
            this.currentHandType = 'pair';
        }

        // Random dealer upcard
        const dealerRank = RANKS[Math.floor(Math.random() * RANKS.length)];
        this.currentDealerUpcard = new Card(dealerRank, randomSuit());
        this.currentHand = hand;
        this.currentOptimal = Strategy.getOptimalAction(hand, this.currentDealerUpcard);
    }

    /**
     * Player submits an action. Returns
     * { correct, isClose, status, optimal, because, card, key, playerAction }.
     * status: 'best' | 'also' (close-call alternative) | 'wrong'.
     * "Also fine" counts as correct for accuracy.
     * Returns null, and records nothing, for an unknown action code.
     */
    answer(actionCode) {
        if (!this.currentHand || !this.currentOptimal) return null;
        if (!Explain.ACTION_NAMES[actionCode]) return null;

        const ev = Explain.evaluate(this.currentHand, this.currentDealerUpcard, actionCode, {
            canDouble: true,
            canSurrender: true,
        });
        const countAsCorrect = ev.status !== 'wrong';

        this.stats.total++;
        if (countAsCorrect) this.stats.correct++;

        const bucket = this.stats.byType[this.currentHandType];
        if (bucket) {
            bucket.total++;
            if (countAsCorrect) bucket.correct++;
        }

        this.history.push({
            handType: this.currentHandType,
            correct: countAsCorrect,
            playerAction: actionCode,
            optimalAction: ev.best,
        });

        return {
            correct: ev.status === 'best',
            isClose: ev.status === 'also',
            status: ev.status,
            optimal: ev.bestName,
            because: ev.because,
            card: ev.card,
            alsoFine: ev.alsoFine.map((a) => Explain.ACTION_NAMES[a]),
            key: ev.key,
            playerAction: Explain.ACTION_NAMES[actionCode] || actionCode,
        };
    }

    /** Get weak spots (hand types with < 80% accuracy after 50+ drills) */
    getWeakSpots() {
        if (this.stats.total < 50) return [];
        const weak = [];
        for (const [type, bucket] of Object.entries(this.stats.byType)) {
            if (bucket.total >= 5) {
                const pct = Math.round((bucket.correct / bucket.total) * 100);
                if (pct < 80) {
                    weak.push({ type, pct, total: bucket.total });
                }
            }
        }
        return weak;
    }

    overallPct() {
        if (this.stats.total === 0) return 0;
        return Math.round((this.stats.correct / this.stats.total) * 100);
    }

    reset() {
        this.stats = {
            total: 0,
            correct: 0,
            byType: {
                hard: { total: 0, correct: 0 },
                soft: { total: 0, correct: 0 },
                pair: { total: 0, correct: 0 },
            },
        };
        this.history = [];
    }
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { DrillMode };
}
