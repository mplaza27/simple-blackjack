/**
 * Basic strategy lookup tables for 6-deck, H17, DAS allowed.
 * Three tables: hard totals, soft totals, pairs.
 * Actions: H = Hit, S = Stand, D = Double (hit if not allowed), P = Split
 * Surrender is Phase 5 — for now, surrender fallback maps to Hit.
 *
 * Dealer upcard key: '2'..'10', 'A'
 * Hard table key: player total 5..17
 * Soft table key: player non-ace card value 2..9 (representing A,2 through A,9)
 * Pair table key: card rank '2'..'A'
 */

const Strategy = (() => {
    // Dealer columns in order: 2, 3, 4, 5, 6, 7, 8, 9, 10, A
    const DEALER_COLS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'A'];

    // Hard totals: player 5-17 vs dealer 2-A
    // Format: { playerTotal: { dealerUpcard: action } }
    const HARD = {
        5:  { '2':'H','3':'H','4':'H','5':'H','6':'H','7':'H','8':'H','9':'H','10':'H','A':'H' },
        6:  { '2':'H','3':'H','4':'H','5':'H','6':'H','7':'H','8':'H','9':'H','10':'H','A':'H' },
        7:  { '2':'H','3':'H','4':'H','5':'H','6':'H','7':'H','8':'H','9':'H','10':'H','A':'H' },
        8:  { '2':'H','3':'H','4':'H','5':'H','6':'H','7':'H','8':'H','9':'H','10':'H','A':'H' },
        9:  { '2':'H','3':'D','4':'D','5':'D','6':'D','7':'H','8':'H','9':'H','10':'H','A':'H' },
        10: { '2':'D','3':'D','4':'D','5':'D','6':'D','7':'D','8':'D','9':'D','10':'H','A':'H' },
        11: { '2':'D','3':'D','4':'D','5':'D','6':'D','7':'D','8':'D','9':'D','10':'D','A':'D' },
        12: { '2':'H','3':'H','4':'S','5':'S','6':'S','7':'H','8':'H','9':'H','10':'H','A':'H' },
        13: { '2':'S','3':'S','4':'S','5':'S','6':'S','7':'H','8':'H','9':'H','10':'H','A':'H' },
        14: { '2':'S','3':'S','4':'S','5':'S','6':'S','7':'H','8':'H','9':'H','10':'H','A':'H' },
        15: { '2':'S','3':'S','4':'S','5':'S','6':'S','7':'H','8':'H','9':'H','10':'H','A':'H' },
        16: { '2':'S','3':'S','4':'S','5':'S','6':'S','7':'H','8':'H','9':'H','10':'H','A':'H' },
        17: { '2':'S','3':'S','4':'S','5':'S','6':'S','7':'S','8':'S','9':'S','10':'S','A':'S' },
    };

    // Soft totals: A,X where X = 2..9
    // Key is the non-ace card value (2-9)
    const SOFT = {
        2: { '2':'H','3':'H','4':'H','5':'D','6':'D','7':'H','8':'H','9':'H','10':'H','A':'H' },
        3: { '2':'H','3':'H','4':'H','5':'D','6':'D','7':'H','8':'H','9':'H','10':'H','A':'H' },
        4: { '2':'H','3':'H','4':'D','5':'D','6':'D','7':'H','8':'H','9':'H','10':'H','A':'H' },
        5: { '2':'H','3':'H','4':'D','5':'D','6':'D','7':'H','8':'H','9':'H','10':'H','A':'H' },
        6: { '2':'H','3':'D','4':'D','5':'D','6':'D','7':'H','8':'H','9':'H','10':'H','A':'H' },
        7: { '2':'D','3':'D','4':'D','5':'D','6':'D','7':'S','8':'S','9':'H','10':'H','A':'H' },
        8: { '2':'S','3':'S','4':'S','5':'S','6':'D','7':'S','8':'S','9':'S','10':'S','A':'S' },
        9: { '2':'S','3':'S','4':'S','5':'S','6':'S','7':'S','8':'S','9':'S','10':'S','A':'S' },
    };

    // Pair splitting: key is the rank of the pair
    // P = Split, H = Hit, S = Stand, D = Double
    const PAIRS = {
        '2':  { '2':'P','3':'P','4':'P','5':'P','6':'P','7':'P','8':'H','9':'H','10':'H','A':'H' },
        '3':  { '2':'P','3':'P','4':'P','5':'P','6':'P','7':'P','8':'H','9':'H','10':'H','A':'H' },
        '4':  { '2':'H','3':'H','4':'H','5':'P','6':'P','7':'H','8':'H','9':'H','10':'H','A':'H' },
        '5':  { '2':'D','3':'D','4':'D','5':'D','6':'D','7':'D','8':'D','9':'D','10':'H','A':'H' },
        '6':  { '2':'P','3':'P','4':'P','5':'P','6':'P','7':'H','8':'H','9':'H','10':'H','A':'H' },
        '7':  { '2':'P','3':'P','4':'P','5':'P','6':'P','7':'P','8':'H','9':'H','10':'H','A':'H' },
        '8':  { '2':'P','3':'P','4':'P','5':'P','6':'P','7':'P','8':'P','9':'P','10':'P','A':'P' },
        '9':  { '2':'P','3':'P','4':'P','5':'P','6':'P','7':'S','8':'P','9':'P','10':'S','A':'S' },
        '10': { '2':'S','3':'S','4':'S','5':'S','6':'S','7':'S','8':'S','9':'S','10':'S','A':'S' },
        'J':  { '2':'S','3':'S','4':'S','5':'S','6':'S','7':'S','8':'S','9':'S','10':'S','A':'S' },
        'Q':  { '2':'S','3':'S','4':'S','5':'S','6':'S','7':'S','8':'S','9':'S','10':'S','A':'S' },
        'K':  { '2':'S','3':'S','4':'S','5':'S','6':'S','7':'S','8':'S','9':'S','10':'S','A':'S' },
        'A':  { '2':'P','3':'P','4':'P','5':'P','6':'P','7':'P','8':'P','9':'P','10':'P','A':'P' },
    };

    const ACTION_NAMES = {
        'H': 'Hit',
        'S': 'Stand',
        'D': 'Double',
        'P': 'Split',
    };

    /**
     * Fallback when the table says Double but doubling is not allowed.
     * Soft 18 (A,7) vs 2-6 and soft 19 (A,8) vs 6 are "Ds": Stand if you
     * cannot double. Every other Double falls back to Hit.
     * softKey is the non-Ace value (2-9), or null for hard/pair hands.
     */
    function doubleFallback(softKey, dk) {
        if (softKey === 7) return 'S';
        if (softKey === 8 && dk === '6') return 'S';
        return 'H';
    }

    /**
     * Normalize dealer upcard to lookup key.
     * Face cards (J/Q/K) map to '10', Ace to 'A'.
     */
    function dealerKey(card) {
        if (!card) return null;
        const rank = card.rank || card;
        if (['J', 'Q', 'K'].includes(rank)) return '10';
        return rank;
    }

    /**
     * Determine hand type: 'pair', 'soft', or 'hard'.
     */
    function handType(hand) {
        if (hand.cards.length === 2 && hand.cards[0].rank === hand.cards[1].rank) {
            return 'pair';
        }
        if (hand.isSoft()) {
            return 'soft';
        }
        return 'hard';
    }

    /**
     * Get the optimal action for a hand vs dealer upcard.
     * Returns action code: 'H', 'S', 'D', or 'P'.
     * opts.noSplit === true plays a pair as its hard or soft total (the Split
     * button is unavailable), so it never returns 'P'.
     */
    function getOptimalAction(hand, dealerUpcard, opts) {
        const dk = dealerKey(dealerUpcard);
        if (!dk) return null;

        let type = handType(hand);
        if (type === 'pair' && opts && opts.noSplit === true) {
            type = hand.isSoft() ? 'soft' : 'hard';
        }
        const canDouble = hand.cards.length === 2;

        if (type === 'pair') {
            const rank = hand.cards[0].rank;
            const pairRow = PAIRS[rank];
            if (pairRow) {
                let action = pairRow[dk];
                if (action === 'D' && !canDouble) action = doubleFallback(null, dk);
                return action;
            }
        }

        if (type === 'soft') {
            const softKey = hand.score() - 11;
            if (softKey >= 2 && softKey <= 9) {
                const softRow = SOFT[softKey];
                if (softRow) {
                    let action = softRow[dk];
                    if (action === 'D' && !canDouble) action = doubleFallback(softKey, dk);
                    return action;
                }
            }
            if (softKey >= 10) return 'S';
            if (softKey === 1) return 'H'; // A,A that cannot split: soft 12
        }

        // Hard total lookup
        const total = hand.score();
        if (total >= 17) return 'S';
        if (total <= 4) return 'H';
        const hardRow = HARD[total];
        if (hardRow) {
            let action = hardRow[dk];
            if (action === 'D' && !canDouble) action = doubleFallback(null, dk);
            return action;
        }

        return 'H'; // fallback
    }

    /**
     * Get the optimal action as a human-readable string.
     */
    function getOptimalActionName(hand, dealerUpcard) {
        const code = getOptimalAction(hand, dealerUpcard);
        return ACTION_NAMES[code] || code;
    }

    /**
     * Get action frequency breakdown for a hand across all dealer upcards.
     * Returns a string like "Stand 60% · Hit 40%" showing how often
     * each action is correct for this hand type across all dealer cards.
     */
    function getFrequencyBreakdown(hand) {
        const type = handType(hand);
        const canDouble = hand.cards.length === 2;
        const counts = {};

        // Look up the row for this hand across all 10 dealer upcards
        for (const dk of DEALER_COLS) {
            let action;
            if (type === 'pair') {
                const rank = hand.cards[0].rank;
                const row = PAIRS[rank];
                action = row ? row[dk] : 'H';
            } else if (type === 'soft') {
                const softKey = hand.score() - 11;
                if (softKey >= 2 && softKey <= 9) {
                    const row = SOFT[softKey];
                    action = row ? row[dk] : 'S';
                } else {
                    action = 'S';
                }
            } else {
                const total = hand.score();
                if (total >= 17) { action = 'S'; }
                else if (total <= 4) { action = 'H'; }
                else {
                    const row = HARD[total];
                    action = row ? row[dk] : 'H';
                }
            }
            // Downgrade Double if can't double (3+ cards)
            if (action === 'D' && !canDouble) {
                const sk = type === 'soft' ? hand.score() - 11 : null;
                action = doubleFallback(sk, dk);
            }
            counts[action] = (counts[action] || 0) + 1;
        }

        // Build readable string sorted by frequency
        const total = DEALER_COLS.length;
        const parts = Object.entries(counts)
            .sort((a, b) => b[1] - a[1])
            .map(([code, n]) => {
                const pct = Math.round((n / total) * 100);
                return `${ACTION_NAMES[code]} ${pct}%`;
            });

        return parts.join(' · ');
    }

    /**
     * Illustrious 18 (Hi-Lo) — count-based deviations from basic strategy.
     * Source: Schlesinger, Blackjack Attack (6 decks, S17), checked against
     * two published H17 charts (Blackjack Apprenticeship H17 chart, 2018, and
     * blackjacktrainer.fyi 6-deck H17). Only entries that are right for this
     * table's rules (H17) are kept. 10 vs A uses the H17 index (+3); the S17
     * book value is +4.
     *
     * Each entry: { id, hand, dealer, index, when, play, basic, desc }
     *   hand     'Hard N', '10-10' or 'Insurance'
     *   when     'gte': play the deviation at a true count >= index
     *            'lt':  play the deviation at a true count <  index
     *   play     the deviation; basic is the table play it replaces
     * id is the entry's number in the published list.
     *
     * Left out on purpose (sources disagree or the play is already basic
     * strategy for H17): #9 11 vs A, #13 16 vs 9, #14 13 vs 2, #16 12 vs 5,
     * #17 12 vs 6, #18 13 vs 3.
     */
    const ILLUSTRIOUS_18 = [
        { id: 1,  hand: 'Insurance', dealer: 'A',  index: 3, when: 'gte', play: 'Insure', basic: 'No', desc: 'Take insurance at a true count of +3 or higher.' },
        { id: 2,  hand: 'Hard 16',   dealer: '10', index: 0, when: 'gte', play: 'S', basic: 'H', desc: 'Stand at a true count of 0 or higher.' },
        { id: 3,  hand: 'Hard 15',   dealer: '10', index: 4, when: 'gte', play: 'S', basic: 'H', desc: 'Stand at a true count of +4 or higher.' },
        { id: 4,  hand: '10-10',     dealer: '5',  index: 5, when: 'gte', play: 'P', basic: 'S', desc: 'Split at a true count of +5 or higher.' },
        { id: 5,  hand: '10-10',     dealer: '6',  index: 4, when: 'gte', play: 'P', basic: 'S', desc: 'Split at a true count of +4 or higher.' },
        { id: 6,  hand: 'Hard 10',   dealer: '10', index: 4, when: 'gte', play: 'D', basic: 'H', desc: 'Double at a true count of +4 or higher.' },
        { id: 7,  hand: 'Hard 12',   dealer: '3',  index: 2, when: 'gte', play: 'S', basic: 'H', desc: 'Stand at a true count of +2 or higher.' },
        { id: 8,  hand: 'Hard 12',   dealer: '2',  index: 3, when: 'gte', play: 'S', basic: 'H', desc: 'Stand at a true count of +3 or higher.' },
        { id: 10, hand: 'Hard 9',    dealer: '2',  index: 1, when: 'gte', play: 'D', basic: 'H', desc: 'Double at a true count of +1 or higher.' },
        { id: 11, hand: 'Hard 10',   dealer: 'A',  index: 3, when: 'gte', play: 'D', basic: 'H', desc: 'Double at a true count of +3 or higher.' },
        { id: 12, hand: 'Hard 9',    dealer: '7',  index: 3, when: 'gte', play: 'D', basic: 'H', desc: 'Double at a true count of +3 or higher.' },
        { id: 15, hand: 'Hard 12',   dealer: '4',  index: 0, when: 'lt',  play: 'H', basic: 'S', desc: 'Hit below a true count of 0.' },
    ];

    /**
     * Get recommended bet multiplier based on true count.
     * Returns { multiplier, label } for bet sizing.
     */
    function getBetRecommendation(trueCount) {
        if (trueCount <= 0) return { multiplier: 1, label: 'Min bet' };
        if (trueCount === 1) return { multiplier: 2, label: '2x' };
        if (trueCount === 2) return { multiplier: 4, label: '4x' };
        if (trueCount === 3) return { multiplier: 8, label: '8x' };
        if (trueCount === 4) return { multiplier: 10, label: '10x' };
        return { multiplier: 12, label: '12x' };
    }

    /** True when the entry's deviation is the right play at this true count. */
    function deviationApplies(dev, trueCount) {
        return dev.when === 'lt' ? trueCount < dev.index : trueCount >= dev.index;
    }

    /**
     * Return the Illustrious 18 entry whose deviation is the right play for
     * this hand at this true count, or null. Only a real change from the table
     * play is returned, so the caller never shows a deviation that matches
     * basic strategy. A double deviation needs a two-card hand and chips:
     * pass opts.canDouble === false when doubling is not allowed. Pass
     * opts.canSplit === false when the pair cannot be split.
     */
    function getDeviation(hand, dealerUpcard, trueCount, opts) {
        const dk = dealerKey(dealerUpcard);
        if (!dk) return null;
        const type = handType(hand);
        const total = hand.score();
        const canDouble = hand.cards.length === 2 && !(opts && opts.canDouble === false);

        for (const dev of ILLUSTRIOUS_18) {
            if (dev.dealer !== dk) continue;

            let match = false;
            if (dev.hand === '10-10') {
                match = type === 'pair' && hand.cards[0].value === 10;
            } else if (dev.hand === 'Hard ' + total) {
                // A pair of 5s is typed 'pair' but is still a hard 10 that never splits.
                match = type === 'hard' || (type === 'pair' && hand.cards[0].rank === '5');
            }
            if (!match) continue;
            if (dev.play === 'D' && !canDouble) continue;
            if (dev.play === 'P' && opts && opts.canSplit === false) continue;
            if (deviationApplies(dev, trueCount)) return dev;
        }
        return null;
    }

    /**
     * Approximate EV for each action given player hand and dealer upcard.
     * Uses simplified probability model based on player total vs dealer upcard.
     * Returns an object like { H: -0.12, S: -0.18, D: -0.24 }
     */
    function getApproxEV(hand, dealerUpcard) {
        const dk = dealerKey(dealerUpcard);
        if (!dk) return {};

        const total = hand.score();
        const soft = hand.isSoft();
        const canDouble = hand.cards.length === 2;

        // Dealer bust probabilities by upcard (approximation from standard tables)
        const dealerBustProb = {
            '2': 0.354, '3': 0.374, '4': 0.404, '5': 0.428, '6': 0.423,
            '7': 0.262, '8': 0.244, '9': 0.230, '10': 0.214, 'A': 0.116
        };

        // Dealer expected final score when not busting (approximate)
        const dealerExpected = {
            '2': 18.8, '3': 18.6, '4': 18.4, '5': 18.2, '6': 18.1,
            '7': 17.8, '8': 18.2, '9': 18.6, '10': 18.8, 'A': 19.2
        };

        const bustP = dealerBustProb[dk] || 0.25;
        const dealerAvg = dealerExpected[dk] || 18.5;

        // Probability player busts on a hit (rough approximation)
        let hitBustProb = 0;
        if (total >= 12) {
            hitBustProb = Math.min((total - 11) / 13, 0.92);
        }

        // Average card value for hit approximation
        const avgHitCard = 6.5;

        // Stand EV: win if dealer busts + win if player total > dealer final
        let standWinProb;
        if (total >= 21) {
            standWinProb = total === 21 ? bustP + (1 - bustP) * 0.9 : 0;
        } else {
            const beatProb = total > dealerAvg ? 0.6 + (total - dealerAvg) * 0.05 :
                             total === Math.round(dealerAvg) ? 0.15 :
                             Math.max(0.05, 0.4 - (dealerAvg - total) * 0.08);
            standWinProb = bustP + (1 - bustP) * Math.min(beatProb, 0.95);
        }
        const standLoseProb = Math.max(0, 1 - standWinProb - 0.08);
        const standEV = standWinProb - standLoseProb;

        // Hit EV: probability of not busting * resulting stand EV + bust penalty
        let hitEV;
        if (total <= 11) {
            // Can't bust on hit
            const newTotal = soft ? Math.min(total + avgHitCard, 21) : total + avgHitCard;
            const newBeatProb = newTotal > dealerAvg ? 0.55 : 0.25;
            hitEV = bustP + (1 - bustP) * newBeatProb - (1 - bustP) * (1 - newBeatProb - 0.08);
        } else {
            const surviveProb = 1 - hitBustProb;
            const newTotal = Math.min(total + 3, 21); // conservative avg improvement
            const newBeatProb = newTotal > dealerAvg ? 0.5 : 0.2;
            const surviveEV = bustP + (1 - bustP) * newBeatProb - (1 - bustP) * (1 - newBeatProb - 0.08);
            hitEV = surviveProb * surviveEV + hitBustProb * (-1);
        }

        const result = {
            S: Math.round(standEV * 100) / 100,
            H: Math.round(hitEV * 100) / 100,
        };

        // Double EV: hit once then stand, doubled stakes
        if (canDouble) {
            result.D = Math.round(hitEV * 2 * 100) / 100;
        }

        // Split EV: rough approximation
        if (hand.isPair() && hand.cards.length === 2) {
            const singleValue = hand.cards[0].value === 11 ? 11 : hand.cards[0].value;
            // Each split hand starts with one card; approximate as slightly worse than initial EV
            const splitHandEV = singleValue >= 8 ? standEV * 0.8 : hitEV * 0.7;
            result.P = Math.round(splitHandEV * 2 * 100) / 100;
        }

        return result;
    }

    return {
        HARD,
        SOFT,
        PAIRS,
        DEALER_COLS,
        ACTION_NAMES,
        ILLUSTRIOUS_18,
        dealerKey,
        handType,
        doubleFallback,
        getOptimalAction,
        getOptimalActionName,
        getFrequencyBreakdown,
        getBetRecommendation,
        getDeviation,
        getApproxEV,
    };
})();

/**
 * Accuracy tracker for strategy decisions.
 * Tracks overall and per hand type (hard/soft/pair).
 */
class AccuracyTracker {
    constructor() {
        this.overall = { correct: 0, total: 0 };
        this.byType = {
            hard: { correct: 0, total: 0 },
            soft: { correct: 0, total: 0 },
            pair: { correct: 0, total: 0 },
        };
        this.misplays = []; // { playerHand, dealerUpcard, playerAction, optimalAction, handType }
    }

    record(handType, wasCorrect) {
        this.overall.total++;
        if (wasCorrect) this.overall.correct++;

        const bucket = this.byType[handType];
        if (bucket) {
            bucket.total++;
            if (wasCorrect) bucket.correct++;
        }
    }

    recordMisplay(playerHand, dealerUpcard, playerAction, optimalAction, handType) {
        this.misplays.push({
            playerHand: playerHand,
            dealerUpcard: dealerUpcard,
            playerAction: playerAction,
            optimalAction: optimalAction,
            handType: handType,
        });
    }

    getMisplaysByType() {
        const grouped = { hard: [], soft: [], pair: [] };
        for (const m of this.misplays) {
            if (grouped[m.handType]) {
                grouped[m.handType].push(m);
            }
        }
        return grouped;
    }

    overallPct() {
        if (this.overall.total === 0) return 0;
        return Math.round((this.overall.correct / this.overall.total) * 100);
    }

    typePct(type) {
        const bucket = this.byType[type];
        if (!bucket || bucket.total === 0) return 0;
        return Math.round((bucket.correct / bucket.total) * 100);
    }

    reset() {
        this.overall = { correct: 0, total: 0 };
        for (const key in this.byType) {
            this.byType[key] = { correct: 0, total: 0 };
        }
        this.misplays = [];
    }
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { Strategy, AccuracyTracker };
}
