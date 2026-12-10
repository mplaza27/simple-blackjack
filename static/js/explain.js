/**
 * Explanations for basic strategy decisions — pure logic, no DOM.
 *
 * - evaluate(): THE judge. It decides the best play, the "also fine" plays and
 *   whether an action is wrong. The Coach, the feedback line, the Why card,
 *   Drill and the progress bar all read this one result, so they cannot
 *   disagree.
 * - because(): one line saying why the best play is the best play.
 * - contextFor(): what the player may do right now (double, split, surrender).
 *
 * Close-call data lives in closecalls.js. Rules of this table: 6 decks,
 * dealer hits soft 17, double after split, late surrender. Texts are
 * qualitative on purpose: no invented numbers.
 */

if (typeof require !== 'undefined') {
    if (typeof Strategy === 'undefined') {
        globalThis.Strategy = require('./strategy.js').Strategy;
    }
    if (typeof CloseCalls === 'undefined') {
        globalThis.CloseCalls = require('./closecalls.js').CloseCalls;
    }
    if (typeof Progress === 'undefined') {
        globalThis.Progress = require('./progress.js').Progress;
    }
}

const Explain = (() => {
    const ACTION_NAMES = { H: 'Hit', S: 'Stand', D: 'Double', P: 'Split', R: 'Surrender' };

    // Raw close-call table, keyed by "kind:row:dealer" (one entry per dealer upcard).
    const CLOSE_CALLS = CloseCalls.TABLE;

    function isCloseCall(rawKey) {
        return CloseCalls.get(rawKey) !== null;
    }

    // ── Context: what the player may do right now ──

    /**
     * Read the live game and say what is allowed. Used by the app, the Coach
     * and the action buttons, so they all use the same rules.
     * doubleBlock says why doubling is off: 'cards' (not the first two cards)
     * or 'chips' (not enough chips), or null when doubling is allowed.
     * canSplit is the same rule the Split button uses: a pair, fewer than 3
     * hands and enough chips for another bet.
     */
    function contextFor(game) {
        const hand = game.playerHand;
        const twoCards = !!hand && hand.cards.length === 2;
        const enoughChips = game.bankroll >= game.bet * 2;
        return {
            canDouble: twoCards && enoughChips,
            doubleBlock: !twoCards ? 'cards' : (!enoughChips ? 'chips' : null),
            canSplit: !!hand && hand.isPair() && game.playerHands.length < 3 &&
                game.bankroll >= game.bet + game.bets.reduce((sum, b) => sum + b, 0),
            canSurrender: twoCards && game.playerHands.length === 1,
        };
    }

    // ── Because: one line per decision ──

    function stiffNote(best, row, dk) {
        // Reason for a Hit or Stand on hard 12-16.
        if (best === 'S') {
            return 'The dealer is weak and may bust. Stand and let them take the risk.';
        }
        if (row === 12 && (dk === '2' || dk === '3')) {
            return 'A 2 or 3 is not weak enough to stand on 12. Hit to try to improve.';
        }
        return 'The dealer likely makes 17 or more. Standing on this total usually loses, so Hit.';
    }

    /**
     * One short "because" for the best play.
     * dk: the dealer upcard key ('2'..'10', 'A').
     * block: why a table Double or Split became Hit or Stand:
     * 'cards', 'chips', 'split' or null.
     */
    function because(cell, best, block, hand, dk) {
        if (block) {
            const verb = best === 'S' ? 'Stand' : 'Hit';
            if (block === 'split') return 'You cannot split this hand now. ' + verb + ' instead.';
            if (block === 'chips') return 'You do not have enough chips to double. ' + verb + ' instead.';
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
            if (t >= 12) return stiffNote(best, t, dk);
            if (best === 'D') {
                if (t === 11) return 'Any ten-value card makes 21. Double to win more from a strong spot.';
                if (t === 10) return 'Any ten-value card makes 20. Double while the dealer is not showing a 10 or Ace.';
                return 'The dealer is weak, and one card can give you a strong total. Double to win more.';
            }
            if (t <= 8) return 'You cannot bust, and this total is too weak to stand on. Hit.';
            if (dk === '10' || dk === 'A') return 'The dealer is too strong to double against. You cannot bust, so just Hit.';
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
            if (dk === '7') return 'An 18 beats the dealer\u2019s most common total against a 7. Stand.';
            return 'Your 18 is good enough here. Splitting adds risk against a strong dealer card.';
        }
        if (best === 'P') {
            if (r === '4') return 'The dealer is very weak, so two hands starting with 4 can profit.';
            if (dk === '7') return 'Against a 7, two new hands beat one weak total.';
            return 'The dealer card is weak enough to split. Two new hands beat one weak total.';
        }
        return 'Splitting is not worth it against this dealer card. Treat it as a hard ' + (2 * parseInt(r, 10)) + ' and Hit.';
    }

    // ── Evaluation ──

    function isDoubleSpot(cell, dk) {
        // True when the plain 2-card table says Double for this spot.
        let row;
        if (cell.kind === 'hard') row = Strategy.HARD[cell.row];
        else if (cell.kind === 'soft') row = Strategy.SOFT[cell.row];
        else row = Strategy.PAIRS[cell.row];
        return !!row && row[dk] === 'D';
    }

    /**
     * Judge an action. Pass action null to ask only for the best play.
     * ctx.canDouble === false means doubling is not allowed (3+ cards or chips).
     * ctx.doubleBlock is 'cards' or 'chips' and picks the reason text.
     * ctx.canSplit === false means a pair cannot be split (3 hands or chips).
     * ctx.canSurrender === true means late surrender is available.
     *
     * key is the strategy cell this decision may score, or null when it must
     * not score: a blocked Double or Split, or a surrender spot where
     * surrender is not offered. The player did not get to play the cell's
     * own play there, so it earns no credit and costs nothing.
     */
    function evaluate(hand, dealerUpcard, action, ctx) {
        const c = ctx || {};
        const dk = Strategy.dealerKey(dealerUpcard);
        const pairBest = Strategy.getOptimalAction(hand, dealerUpcard);
        // A pair that cannot be split is played as its hard or soft total.
        const splitBlocked = c.canSplit === false && pairBest === 'P';
        const lookup = splitBlocked ? { noSplit: true } : undefined;
        const cell = Progress.cellOf(hand, dealerUpcard, lookup);
        let tableBest = splitBlocked ? Strategy.getOptimalAction(hand, dealerUpcard, lookup) : pairBest;
        let block = splitBlocked ? 'split' : null;
        if (tableBest === 'D' && c.canDouble === false) {
            tableBest = Strategy.doubleFallback(cell && cell.kind === 'soft' ? cell.row : null, dk);
            block = c.doubleBlock === 'chips' && hand.cards.length === 2 ? 'chips' : 'cards';
        } else if (hand.cards.length > 2 && cell && isDoubleSpot(cell, dk)) {
            // A 3+ card hand already got the fallback inside getOptimalAction.
            block = 'cards';
        }

        const cc = cell ? CloseCalls.get(cell.kind + ':' + cell.row + ':' + dk) : null;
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

        const doubleBlocked = block === 'cards' || block === 'chips';
        // A surrender spot where surrender is not available (3+ cards, after a
        // split) is the "cell not available" case: the move is judged and shown
        // but the surrender cell is neither earned nor reset (key stays null).
        const surrenderMissed = !!cc && !!cc.surrender && best !== 'R';
        const scored = !!cell && !splitBlocked && !doubleBlocked && !surrenderMissed;

        let status = 'wrong';
        if (action === best) status = 'best';
        else if (alsoFine.indexOf(action) >= 0) status = 'also';

        return {
            cell,
            key: scored ? cell.key : null,
            best,
            bestName: ACTION_NAMES[best],
            alsoFine,
            status,
            closeCall: !!cc,
            card: cc ? { title: 'Close call', why: cc.why, other: cc.other } : null,
            because: because(cell, best, best === 'R' ? null : block, hand, dk),
        };
    }

    /** One short note about what the decision did to the spot's streak. */
    function spotNote(info) {
        if (!info || info.ignored) return '';
        const need = Progress.MASTERY_STREAK;
        if (info.newlyMastered) return 'Spot mastered! Nice work.';
        if (info.reEarned) return 'Review cleared. This spot is solid again.';
        // A wrong move on an earned cell is a mistake first: it needs review,
        // whether or not the hint was open.
        if (info.hint && !info.needsReview) return 'You used the hint, so this spot starts over.';
        if (info.outcome === 'wrong') {
            return info.needsReview
                ? 'Marked as needs review. Get it right ' + need + ' times in a row to clear it.'
                : 'Streak reset. Get it right ' + need + ' times in a row.';
        }
        if (info.outcome === 'also') return 'Also fine, so your spot streak stays.';
        if (info.earned) return 'This spot is already mastered.';
        return 'Spot streak: ' + info.streakAfter + ' of ' + need + '.';
    }

    return {
        ACTION_NAMES,
        CLOSE_CALLS,
        isCloseCall,
        contextFor,
        because,
        evaluate,
        spotNote,
    };
})();

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { Explain };
}
