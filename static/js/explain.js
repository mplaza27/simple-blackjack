/**
 * Explanations for basic strategy decisions — pure logic, no DOM.
 *
 * - evaluate(): judges a player action as 'best', 'also' (a close-call
 *   alternative that is fine) or 'wrong'.
 * - because(): one line saying why the best play is the best play.
 * - CLOSE_CALLS: cells where two plays are near-equal or depend on the rules.
 *
 * Rules of this table: 6 decks, dealer hits soft 17, double after split,
 * late surrender. Texts are qualitative on purpose: no invented numbers.
 */

if (typeof require !== 'undefined') {
    if (typeof Strategy === 'undefined') {
        globalThis.Strategy = require('./strategy.js').Strategy;
    }
    if (typeof Progress === 'undefined') {
        globalThis.Progress = require('./progress.js').Progress;
    }
}

const Explain = (() => {
    const ACTION_NAMES = { H: 'Hit', S: 'Stand', D: 'Double', P: 'Split', R: 'Surrender' };

    // ── Close calls ──
    // base: the table play. alsoFine: other plays that are acceptable when the
    // table play is available. surrender: late surrender is the best play when
    // offered (first two cards), and the table play becomes "also fine".

    const CLOSE_CALLS = {};

    function addCalls(keys, cfg) {
        for (const k of keys) CLOSE_CALLS[k] = cfg;
    }

    addCalls(['hard:16:10'], {
        base: 'H', alsoFine: ['S'], surrender: true,
        why: 'Every play loses more often than it wins here. Giving up half your bet loses a little less than Hit or Stand.',
        other: 'Stand is right at a true count of zero or higher. Without surrender, Hit and Stand are very close.',
    });
    addCalls(['hard:15:10'], {
        base: 'H', alsoFine: [], surrender: true,
        why: 'Standing on 15 against a 10 usually loses, and hitting risks a bust. Giving up half your bet loses a little less than Hit.',
        other: 'Hit is right when surrender is not offered. Stand is right at a high true count.',
    });
    addCalls(['hard:16:9'], {
        base: 'H', alsoFine: [], surrender: true,
        why: 'A 9 is strong enough that Hit and Stand both lose more than they win. Giving up half your bet loses a little less than Hit.',
        other: 'Hit is right when surrender is not offered. Stand is right at a very high true count.',
    });
    addCalls(['hard:16:A'], {
        base: 'H', alsoFine: [], surrender: true,
        why: 'An Ace is the dealer\u2019s strongest card. Giving up half your bet loses a little less than Hit.',
        other: 'Hit is right when surrender is not offered.',
    });
    addCalls(['hard:15:A'], {
        base: 'H', alsoFine: [], surrender: true,
        why: 'An Ace is the dealer\u2019s strongest card, and this dealer hits soft 17. Giving up half your bet loses a little less than Hit.',
        other: 'Hit is right when surrender is not offered. If the dealer stood on soft 17, Hit would be standard.',
    });
    addCalls(['hard:17:A'], {
        base: 'S', alsoFine: [], surrender: true,
        why: 'A 17 is a weak hand against an Ace, and this dealer hits soft 17. Giving up half your bet loses a little less than Stand.',
        other: 'Stand is right when surrender is not offered. If the dealer stood on soft 17, Stand would be standard.',
    });
    addCalls(['hard:12:2', 'hard:12:3'], {
        base: 'H', alsoFine: [],
        why: 'Standing on 12 only works when the dealer is likely to bust. A 2 or 3 is not weak enough for that.',
        other: 'At a higher true count, Stand becomes the better play.',
    });
    addCalls(['hard:12:4'], {
        base: 'S', alsoFine: ['H'],
        why: 'A 4 is weak, so Stand lets the dealer bust. The gain over Hit is small.',
        other: 'At a low or negative true count, Hit is better.',
    });
    addCalls(['hard:13:2'], {
        base: 'S', alsoFine: ['H'],
        why: 'A 2 is weak enough that Stand is slightly better. The gain over Hit is small.',
        other: 'At a low or negative true count, Hit is better.',
    });
    addCalls(['hard:11:A'], {
        base: 'D', alsoFine: ['H'],
        why: 'Any ten-value card makes 21. This dealer hits soft 17, which makes doubling worth it.',
        other: 'If the dealer stands on soft 17, Hit is the standard play. You also Hit if you cannot double.',
    });
    addCalls(['hard:10:10', 'hard:10:A'], {
        base: 'H', alsoFine: [],
        why: 'A 10 or Ace is the dealer\u2019s strongest start, so a double is risky. Hit is safer because you cannot bust.',
        other: 'At a high true count, Double is right.',
    });
    addCalls(['soft:7:2'], {
        base: 'D', alsoFine: ['S'],
        why: 'You cannot bust on one card, and a 2 is a weak dealer card. Doubling gives you a small edge over Stand.',
        other: 'If the dealer stands on soft 17, Stand is standard. You also Stand if you cannot double.',
    });
    addCalls(['soft:7:9', 'soft:7:10', 'soft:7:A'], {
        base: 'H', alsoFine: ['S'],
        why: 'Soft 18 is weak against a 9, a 10 or an Ace. You cannot bust on one card, so Hit has little risk.',
        other: 'Stand is a close second. Against an Ace, Stand is standard if the dealer stands on soft 17.',
    });
    addCalls(['soft:8:6'], {
        base: 'D', alsoFine: ['S'],
        why: 'A 6 is the dealer\u2019s weakest card, and you cannot bust on one card. Doubling soft 19 earns a little more than Stand.',
        other: 'If the dealer stands on soft 17, Stand is standard. You also Stand if you cannot double.',
    });
    addCalls(['pair:9:7'], {
        base: 'S', alsoFine: [],
        why: 'Against a 7, your 18 beats the dealer\u2019s most common total. Splitting would break up a good hand.',
        other: '',
    });
    addCalls(['pair:2:2', 'pair:2:3', 'pair:3:2', 'pair:3:3', 'pair:4:5', 'pair:4:6', 'pair:6:2'], {
        base: 'P', alsoFine: [],
        why: 'Splitting here only pays because double after split is allowed. A weak dealer card lets each new hand double.',
        other: 'Without double after split, Hit is the usual play.',
    });
    addCalls(['pair:10:5', 'pair:10:6'], {
        base: 'S', alsoFine: [],
        why: 'Twenty almost always wins, so you keep it. Splitting would break it into two weaker hands.',
        other: 'At a very high true count, splitting tens against a 5 or 6 is right.',
    });

    function isCloseCall(key) {
        return Object.prototype.hasOwnProperty.call(CLOSE_CALLS, key);
    }

    // ── Because: one line per decision ──

    function weakDealer(col) {
        return ['2', '3', '4', '5', '6'].indexOf(col) >= 0;
    }

    function stiffNote(best, cell) {
        // Reason for a Hit or Stand on hard 12-16.
        if (best === 'S') {
            return 'The dealer is weak and may bust. Stand and let them take the risk.';
        }
        if (cell.row === 12 && (cell.col === '2' || cell.col === '3')) {
            return 'A 2 or 3 is not weak enough to stand on 12. Hit to try to improve.';
        }
        return 'The dealer likely makes 17 or more. Standing on this total usually loses, so Hit.';
    }

    /**
     * One short "because" for the best play.
     * fallback: true if the table said Double but doubling is not allowed.
     */
    function because(cell, best, fallback, hand) {
        if (fallback) {
            const verb = best === 'S' ? 'Stand' : 'Hit';
            return 'You can only double on your first two cards. ' + verb + ' instead.';
        }
        if (best === 'R') {
            return 'Giving up half your bet loses less than playing this hand on.';
        }
        if (!cell) {
            const total = hand ? hand.score() : 0;
            if (total === 21) return 'You have 21. Nothing beats it, so Stand.';
            return 'This total is strong enough. Hitting risks a bust for little gain.';
        }

        if (cell.kind === 'hard') {
            const t = cell.row;
            if (t >= 17) return 'Seventeen or more is strong enough. Hitting risks a bust for little gain.';
            if (t >= 12) return stiffNote(best, cell);
            if (best === 'D') {
                if (t === 11) return 'Any ten-value card makes 21. Double to win more from a strong spot.';
                if (t === 10) return 'Any ten-value card makes 20. Double while the dealer is not showing a 10 or Ace.';
                return 'The dealer is weak, and one card can give you a strong total. Double to win more.';
            }
            if (t <= 8) return 'You cannot bust, and this total is too weak to stand on. Hit.';
                        if (cell.col === '10' || cell.col === 'A') return 'The dealer is too strong to double against. You cannot bust, so just Hit.';
            return 'The dealer is not weak enough to double against. You cannot bust, so just Hit.';
        }

        if (cell.kind === 'soft') {
            const total = 11 + cell.row;
            if (best === 'D') return 'You cannot bust on one card, and the dealer is weak. Double to win more at low risk.';
            if (best === 'S') {
                if (cell.row === 7) return 'Soft 18 is good enough against a 7 or 8. Stand.';
                return 'Soft ' + total + ' is already strong. Stand.';
            }
            if (cell.row === 7) return 'The dealer is strong, and soft 18 is not. You cannot bust on one card, so Hit.';
            return 'Soft ' + total + ' is weak, and you cannot bust on one card. Hit to improve.';
        }

        // pair
        const r = cell.row;
        if (r === 'A') return 'A pair of Aces is only a weak 12. Split them into two hands that start with an Ace.';
        if (r === '8') return 'A pair of 8s is a weak 16. Two hands starting with 8 do better.';
        if (r === '10') return 'Twenty is a very strong hand. Splitting would break it up.';
        if (r === '5') {
            if (best === 'D') return 'Two 5s make a hard 10, a good doubling hand. Do not split them.';
            return 'Two 5s make a hard 10. Against a 10 or Ace, Hit.';
        }
        if (r === '9') {
            if (best === 'P') return 'Two hands starting with 9 do better than one 18 here.';
            if (cell.col === '7') return 'An 18 beats the dealer\u2019s most common total against a 7. Stand.';
            return 'Your 18 is good enough here. Splitting adds risk against a strong dealer card.';
        }
        if (best === 'P') {
            if (r === '4') return 'The dealer is very weak, so two hands starting with 4 can profit.';
            return 'The dealer card is weak enough to split. Two new hands beat one weak total.';
        }
        return 'Splitting is not worth it against this dealer card. Treat it as a hard ' + (2 * parseInt(r, 10)) + ' and Hit.';
    }

    // ── Evaluation ──

    /**
     * Judge an action.
     * ctx.canDouble === false means doubling is not allowed (3+ cards or chips).
     * ctx.canSurrender === true means late surrender is available.
     */
    function evaluate(hand, dealerUpcard, action, ctx) {
        const c = ctx || {};
        const cell = Progress.cellOf(hand, dealerUpcard);
        const dk = Strategy.dealerKey(dealerUpcard);
        let tableBest = Strategy.getOptimalAction(hand, dealerUpcard);
        let fallback = false;
        if (tableBest === 'D' && c.canDouble === false) {
            tableBest = Strategy.doubleFallback(cell && cell.kind === 'soft' ? cell.row : null, dk);
            fallback = true;
        }
        // A 3+ card hand already got the fallback inside getOptimalAction.
        const sawFallback = fallback || (hand.cards.length > 2 && cell && isDoubleCell(cell));

        const cc = cell && isCloseCall(cell.key) ? CLOSE_CALLS[cell.key] : null;
        let best = tableBest;
        let alsoFine = [];
        if (cc) {
            if (cc.surrender && c.canSurrender && hand.cards.length === 2) {
                best = 'R';
                alsoFine = [tableBest].concat(cc.alsoFine);
            } else if (tableBest === cc.base) {
                alsoFine = cc.alsoFine.slice();
            }
        }

        let status = 'wrong';
        if (action === best) status = 'best';
        else if (alsoFine.indexOf(action) >= 0) status = 'also';

        return {
            cell,
            key: cell ? cell.key : null,
            best,
            bestName: ACTION_NAMES[best],
            alsoFine,
            status,
            closeCall: !!cc,
            card: cc ? { title: 'Close call', why: cc.why, other: cc.other } : null,
            because: because(cell, best, sawFallback && best !== 'R', hand),
        };
    }

    /** One short note about what the decision did to the spot's streak. */
    function spotNote(info) {
        if (!info || info.ignored) return '';
        if (info.newlyMastered) return 'Spot mastered! Nice work.';
        if (info.hint) return 'You used the hint, so this spot starts over.';
        if (info.outcome === 'wrong') {
            return info.lostMastery
                ? 'This spot is no longer mastered. Get it right 3 times in a row.'
                : 'Streak reset. Get it right 3 times in a row.';
        }
        if (info.outcome === 'also') return 'Also fine, so your spot streak stays.';
        return 'Spot streak: ' + info.streakAfter + ' of ' + Progress.MASTERY_STREAK + '.';
    }

    function isDoubleCell(cell) {
        // True when the plain 2-card table says Double for this cell.
        let row;
        if (cell.kind === 'hard') row = Strategy.HARD[cell.row];
        else if (cell.kind === 'soft') row = Strategy.SOFT[cell.row];
        else row = Strategy.PAIRS[cell.row];
        return !!row && row[cell.col] === 'D';
    }

    return {
        ACTION_NAMES,
        CLOSE_CALLS,
        isCloseCall,
        because,
        evaluate,
        spotNote,
    };
})();

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { Explain };
}
