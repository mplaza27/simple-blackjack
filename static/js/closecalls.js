/**
 * Close-call table: spots where two plays are near-equal, or the best play
 * depends on the rules or the count. Pure data, no DOM.
 *
 * Rules of this table: 6 decks, dealer hits soft 17, double after split,
 * late surrender. Texts are qualitative on purpose: no invented numbers.
 *
 * Keys are raw spots: "kind:row:dealer", for example "hard:16:10".
 * base: the table play. alsoFine: other plays that are acceptable when the
 * table play is available. surrender: late surrender is the best play when
 * offered (first two cards), and the table play becomes "also fine".
 *
 * Progress groups neighbouring spots into one cell only when the chart play
 * and the whole entry here are identical. Keep that in mind when editing.
 */

const CloseCalls = (() => {
    const TABLE = {};

    function addCalls(keys, cfg) {
        for (const k of keys) TABLE[k] = cfg;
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
        other: 'At a negative true count, Hit is better.',
    });
    addCalls(['hard:13:2'], {
        base: 'S', alsoFine: [],
        why: 'A 2 is weak enough that Stand is slightly better than Hit.',
        other: 'At a clearly negative true count, Hit is better.',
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
    addCalls(['pair:8:A'], {
        base: 'P', alsoFine: [], surrender: true,
        why: 'An Ace is the dealer\u2019s strongest card, and this dealer hits soft 17. Giving up half your bet loses a little less than splitting.',
        other: 'Split is right when surrender is not offered. If the dealer stood on soft 17, Split would be standard.',
    });
    addCalls(['pair:2:2', 'pair:2:3', 'pair:3:2', 'pair:3:3', 'pair:4:5', 'pair:4:6', 'pair:6:2'], {
        base: 'P', alsoFine: [],
        why: 'Splitting here only pays because double after split is allowed. A weak dealer card lets each new hand double.',
        other: 'Without double after split, Hit is the usual play.',
    });
    addCalls(['pair:10:5', 'pair:10:6'], {
        base: 'S', alsoFine: [],
        why: 'Twenty almost always wins, so you keep it. Splitting would break it into two weaker hands.',
        other: 'At a high true count, splitting tens against a 5 or 6 is right.',
    });

    function get(rawKey) {
        return Object.prototype.hasOwnProperty.call(TABLE, rawKey) ? TABLE[rawKey] : null;
    }

    return { TABLE, get };
})();

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { CloseCalls };
}
