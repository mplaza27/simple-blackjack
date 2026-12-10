import { describe, it, expect } from 'vitest';
import { Card } from '../../static/js/card.js';
import { Hand } from '../../static/js/hand.js';
import { Strategy } from '../../static/js/strategy.js';

function hand(...ranks) {
    const h = new Hand();
    for (const r of ranks) h.addCard(new Card(r, '♠'));
    return h;
}
const up = (r) => new Card(r, '♥');

/**
 * The expected list is typed out here on purpose, separately from the data in
 * strategy.js. Every row: published number, hand, dealer, index, direction,
 * deviation play, basic play (6 decks, H17, as in this table).
 * Sources: Schlesinger "Blackjack Attack" (S17), Blackjack Apprenticeship H17
 * chart (2018), blackjacktrainer.fyi 6-deck H17. 10 vs A is +3 for H17.
 */
const EXPECTED = [
    { id: 2,  hand: 'Hard 16', dealer: '10', index: 0, when: 'gte', play: 'S', basic: 'H', cards: ['10', '6'] },
    { id: 3,  hand: 'Hard 15', dealer: '10', index: 4, when: 'gte', play: 'S', basic: 'H', cards: ['10', '5'] },
    { id: 4,  hand: '10-10',   dealer: '5',  index: 5, when: 'gte', play: 'P', basic: 'S', cards: ['K', 'K'] },
    { id: 5,  hand: '10-10',   dealer: '6',  index: 4, when: 'gte', play: 'P', basic: 'S', cards: ['Q', 'Q'] },
    { id: 6,  hand: 'Hard 10', dealer: '10', index: 4, when: 'gte', play: 'D', basic: 'H', cards: ['6', '4'] },
    { id: 7,  hand: 'Hard 12', dealer: '3',  index: 2, when: 'gte', play: 'S', basic: 'H', cards: ['10', '2'] },
    { id: 8,  hand: 'Hard 12', dealer: '2',  index: 3, when: 'gte', play: 'S', basic: 'H', cards: ['10', '2'] },
    { id: 10, hand: 'Hard 9',  dealer: '2',  index: 1, when: 'gte', play: 'D', basic: 'H', cards: ['5', '4'] },
    { id: 11, hand: 'Hard 10', dealer: 'A',  index: 3, when: 'gte', play: 'D', basic: 'H', cards: ['6', '4'] },
    { id: 12, hand: 'Hard 9',  dealer: '7',  index: 3, when: 'gte', play: 'D', basic: 'H', cards: ['5', '4'] },
    { id: 15, hand: 'Hard 12', dealer: '4',  index: 0, when: 'lt',  play: 'H', basic: 'S', cards: ['10', '2'] },
];

// Published entries that are deliberately not kept (see strategy.js).
const REMOVED_IDS = [9, 13, 14, 16, 17, 18];

describe('Illustrious 18 data', () => {
    it('has exactly the expected entries plus insurance', () => {
        const rows = Strategy.ILLUSTRIOUS_18.filter((d) => d.hand !== 'Insurance');
        expect(rows).toHaveLength(EXPECTED.length);
        expect(Strategy.ILLUSTRIOUS_18.find((d) => d.hand === 'Insurance')).toMatchObject({ dealer: 'A', index: 3, when: 'gte' });
    });

    it('ids are unique, within 1-18, and none of the removed ones are present', () => {
        const ids = Strategy.ILLUSTRIOUS_18.map((d) => d.id);
        expect(new Set(ids).size).toBe(ids.length);
        for (const id of ids) {
            expect(id).toBeGreaterThanOrEqual(1);
            expect(id).toBeLessThanOrEqual(18);
            expect(REMOVED_IDS).not.toContain(id);
        }
    });

    for (const e of EXPECTED) {
        describe('#' + e.id + ' ' + e.hand + ' vs ' + e.dealer, () => {
            const dev = () => Strategy.ILLUSTRIOUS_18.find((d) => d.id === e.id);

            it('has the right hand, upcard, index, direction and plays', () => {
                expect(dev()).toMatchObject({
                    hand: e.hand, dealer: e.dealer, index: e.index, when: e.when, play: e.play, basic: e.basic,
                });
            });

            it('basic strategy in the table is the play being replaced', () => {
                const h = hand(...e.cards);
                expect(Strategy.getOptimalAction(h, up(e.dealer))).toBe(e.basic);
                expect(e.play).not.toBe(e.basic);
            });

            it('getDeviation flips exactly at the index', () => {
                const h = hand(...e.cards);
                const d = up(e.dealer);
                const atIndex = Strategy.getDeviation(h, d, e.index);
                const justBelow = Strategy.getDeviation(h, d, e.index - 1);
                const justAbove = Strategy.getDeviation(h, d, e.index + 1);
                if (e.when === 'gte') {
                    expect(atIndex && atIndex.id).toBe(e.id);
                    expect(justAbove && justAbove.id).toBe(e.id);
                    expect(justBelow).toBeNull();
                    expect(Strategy.getDeviation(h, d, e.index - 0.1)).toBeNull();
                } else {
                    expect(justBelow && justBelow.id).toBe(e.id);
                    expect(Strategy.getDeviation(h, d, e.index - 0.1) && true).toBe(true);
                    expect(atIndex).toBeNull();
                    expect(justAbove).toBeNull();
                }
            });

            it('does not apply against other dealer upcards', () => {
                const h = hand(...e.cards);
                for (const other of ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'A']) {
                    if (other === e.dealer) continue;
                    const d = Strategy.getDeviation(h, up(other), 20);
                    // Another entry may match this other upcard; it must not be this one.
                    expect(d === null || d.id !== e.id).toBe(true);
                }
            });
        });
    }

    it('face cards count as 10 for the dealer upcard and for 10-10', () => {
        expect(Strategy.getDeviation(hand('10', '6'), up('K'), 0).id).toBe(2);
        expect(Strategy.getDeviation(hand('J', 'J'), up('5'), 5).id).toBe(4);
    });

    it('8-8 is a pair, so the hard 16 entries never match it', () => {
        expect(Strategy.getDeviation(hand('8', '8'), up('10'), 5)).toBeNull();
    });

    it('a double deviation needs two cards and chips', () => {
        expect(Strategy.getDeviation(hand('6', '4'), up('10'), 4).id).toBe(6);
        expect(Strategy.getDeviation(hand('2', '3', '4'), up('2'), 5)).toBeNull(); // hard 9, 3 cards
        expect(Strategy.getDeviation(hand('6', '4'), up('10'), 4, { canDouble: false })).toBeNull();
    });

    it('never reports a deviation that matches the table play', () => {
        for (const e of EXPECTED) {
            for (const tc of [-5, -2, -1, 0, 1, 2, 3, 4, 5, 8]) {
                const h = hand(...e.cards);
                const dev = Strategy.getDeviation(h, up(e.dealer), tc);
                if (dev) expect(dev.play).not.toBe(Strategy.getOptimalAction(h, up(e.dealer)));
            }
        }
    });

    it('describes the deviation with no contradictory sign or number', () => {
        for (const d of Strategy.ILLUSTRIOUS_18) {
            const sign = d.index > 0 ? '+' + d.index : String(d.index);
            if (d.when === 'gte') {
                expect(d.desc, 'id ' + d.id).toContain('true count of ' + sign + ' or higher');
            } else {
                expect(d.desc, 'id ' + d.id).toContain('below a true count of ' + sign);
            }
        }
    });
});
