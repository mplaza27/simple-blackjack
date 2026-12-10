/**
 * One decision at a time — pure logic, no DOM.
 *
 * A "decision" is the spot the player is looking at before they pick Hit,
 * Stand, Double, Split or Surrender. This tracker owns two facts about it:
 *
 * - open: the spot has not been judged yet, so the next action counts once.
 * - hint: the Coach was opened for this spot, so it earns no mastery credit.
 *
 * begin() is idempotent. Calling it again while a decision is open keeps the
 * hint flag, so a redraw can never clear it by accident. Only judge() closes a
 * decision, and the next begin() opens a fresh one without a hint.
 *
 * Only a player action goes through judge(). The game moving on by itself
 * (split Aces, a bust, the dealer playing out) never does, so it is never
 * scored.
 */

if (typeof require !== 'undefined' && typeof Explain === 'undefined') {
    globalThis.Explain = require('./explain.js').Explain;
}

const Decision = (() => {
    function create() {
        let open = false;
        let hint = false;

        return {
            /** Open a decision. Does nothing when one is already open. */
            begin() {
                if (open) return;
                open = true;
                hint = false;
            },

            /** Drop the open decision without judging it (hand over, new hand). */
            close() {
                open = false;
                hint = false;
            },

            /** The Coach was shown for the open decision. False when none is open. */
            revealHint() {
                if (!open) return false;
                hint = true;
                return true;
            },

            isOpen() {
                return open;
            },

            hintShown() {
                return open && hint;
            },

            /**
             * Judge the player's action for the open decision, once.
             * Returns { ev, hint, ctx } or null when no decision is open.
             * The caller records the result, so the hint flag travels with it.
             */
            judge(game, actionCode) {
                if (!open) return null;
                const hand = game.playerHand;
                const upcard = game.dealerUpcard();
                if (!hand || !upcard) return null;
                const ctx = Explain.contextFor(game);
                const ev = Explain.evaluate(hand, upcard, actionCode, ctx);
                const result = { ev, hint, ctx };
                open = false;
                hint = false;
                return result;
            },
        };
    }

    return { create };
})();

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { Decision };
}
