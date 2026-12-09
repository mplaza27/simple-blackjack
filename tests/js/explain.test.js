import { describe, it, expect } from 'vitest';
import { Card } from '../../static/js/card.js';
import { Hand } from '../../static/js/hand.js';
import { Strategy } from '../../static/js/strategy.js';
import { Progress } from '../../static/js/progress.js';
import { Explain } from '../../static/js/explain.js';
import { DrillMode } from '../../static/js/drill.js';

function hand(...ranks) {
    const h = new Hand();
    for (const r of ranks) h.addCard(new Card(r, '♠'));
    return h;
}
const up = (r) => new Card(r, '♥');
const ctx2 = { canDouble: true, canSurrender: true };

function sentences(text) {
    return (text.match(/[.!?](\s|$)/g) || []).length;
}

/** A representative 2-card hand for a cell. */
function handFor(cell) {
    if (cell.kind === 'soft') return hand('A', String(cell.row));
    if (cell.kind === 'pair') return hand(cell.row, cell.row);
    const total = cell.row === 8 ? 8 : cell.row;
    for (let r1 = 2; r1 <= 10; r1++) {
        const r2 = total - r1;
        if (r2 >= 2 && r2 <= 10 && r1 !== r2) return hand(String(r1), String(r2));
    }
    throw new Error('no hand for ' + cell.key);
}

describe('close call table', () => {
    it('only references real cells', () => {
        for (const key of Object.keys(Explain.CLOSE_CALLS)) {
            expect(Progress.CELL_BY_KEY[key], key).toBeDefined();
        }
    });

    it('base plays match the strategy table', () => {
        for (const [key, cc] of Object.entries(Explain.CLOSE_CALLS)) {
            const cell = Progress.CELL_BY_KEY[key];
            const h = handFor(cell);
            expect(Strategy.getOptimalAction(h, up(cell.col)), key).toBe(cc.base);
        }
    });

    it('covers the examples from the brief', () => {
        for (const key of ['hard:16:10', 'soft:7:2', 'soft:7:9', 'soft:7:10', 'hard:11:A', 'pair:9:7']) {
            expect(Explain.isCloseCall(key), key).toBe(true);
        }
    });

    it('every why/other text is at most two short sentences', () => {
        for (const [key, cc] of Object.entries(Explain.CLOSE_CALLS)) {
            expect(sentences(cc.why), key + ' why').toBeLessThanOrEqual(2);
            expect(sentences(cc.why), key + ' why').toBeGreaterThan(0);
            expect(sentences(cc.other), key + ' other').toBeLessThanOrEqual(2);
        }
    });
});

describe('evaluate: best / also / wrong', () => {
    it('marks the table play as best', () => {
        const r = Explain.evaluate(hand('10', '2'), up('4'), 'S', ctx2);
        expect(r.status).toBe('best');
        expect(r.bestName).toBe('Stand');
        expect(r.closeCall).toBe(true);
    });

    it('marks a close-call alternative as also fine, not wrong', () => {
        // Hard 12 vs 4: Stand is best, Hit is close.
        const r = Explain.evaluate(hand('10', '2'), up('4'), 'H', ctx2);
        expect(r.status).toBe('also');
        expect(r.card).not.toBeNull();
    });

    it('marks a clear mistake as wrong', () => {
        const r = Explain.evaluate(hand('10', '2'), up('4'), 'D', ctx2);
        expect(r.status).toBe('wrong');
    });

    it('soft 18 vs 2: Stand is also fine, Hit is wrong', () => {
        expect(Explain.evaluate(hand('A', '7'), up('2'), 'D', ctx2).status).toBe('best');
        expect(Explain.evaluate(hand('A', '7'), up('2'), 'S', ctx2).status).toBe('also');
        expect(Explain.evaluate(hand('A', '7'), up('2'), 'H', ctx2).status).toBe('wrong');
    });

    it('soft 18 vs 9/10/A: Hit best, Stand also fine', () => {
        for (const d of ['9', '10', 'K', 'A']) {
            expect(Explain.evaluate(hand('A', '7'), up(d), 'H', ctx2).status).toBe('best');
            expect(Explain.evaluate(hand('A', '7'), up(d), 'S', ctx2).status).toBe('also');
        }
    });

    it('hard 11 vs A: Double best, Hit also fine', () => {
        expect(Explain.evaluate(hand('5', '6'), up('A'), 'D', ctx2).status).toBe('best');
        expect(Explain.evaluate(hand('5', '6'), up('A'), 'H', ctx2).status).toBe('also');
        expect(Explain.evaluate(hand('5', '6'), up('A'), 'S', ctx2).status).toBe('wrong');
    });

    it('split 9s vs 7: Stand is best and splitting is not excused', () => {
        const r = Explain.evaluate(hand('9', '9'), up('7'), 'S', ctx2);
        expect(r.status).toBe('best');
        expect(r.closeCall).toBe(true);
        expect(Explain.evaluate(hand('9', '9'), up('7'), 'P', ctx2).status).toBe('wrong');
    });

    it('treats J/Q/K upcards like 10', () => {
        expect(Explain.evaluate(hand('A', '7'), up('Q'), 'H', ctx2).status).toBe('best');
    });

    it('every cell: best action is best, nothing else is wrongly excused', () => {
        const noSurrender = { canDouble: true, canSurrender: false };
        for (const cell of Progress.ALL_CELLS) {
            const h = handFor(cell);
            const dealer = up(cell.col);
            const ev = Explain.evaluate(h, dealer, 'S', noSurrender);
            expect(Explain.evaluate(h, dealer, ev.best, noSurrender).status, cell.key).toBe('best');
            for (const a of ev.alsoFine) {
                expect(Explain.CLOSE_CALLS[cell.key], cell.key).toBeDefined();
                expect(Explain.evaluate(h, dealer, a, noSurrender).status).toBe('also');
            }
            if (!Explain.isCloseCall(cell.key)) expect(ev.alsoFine, cell.key).toEqual([]);
            expect(ev.because.length, cell.key).toBeGreaterThan(10);
            expect(sentences(ev.because), cell.key + ': ' + ev.because).toBeLessThanOrEqual(2);
        }
    });
});

describe('surrender', () => {
    it('16 vs 10: Surrender best, Hit and Stand also fine', () => {
        expect(Explain.evaluate(hand('10', '6'), up('10'), 'R', ctx2).status).toBe('best');
        expect(Explain.evaluate(hand('10', '6'), up('10'), 'H', ctx2).status).toBe('also');
        expect(Explain.evaluate(hand('10', '6'), up('10'), 'S', ctx2).status).toBe('also');
        expect(Explain.evaluate(hand('10', '6'), up('10'), 'D', ctx2).status).toBe('wrong');
    });

    it('16 vs 10 without surrender: Hit best, Stand also fine, Surrender wrong', () => {
        const c = { canDouble: true, canSurrender: false };
        expect(Explain.evaluate(hand('10', '6'), up('10'), 'H', c).status).toBe('best');
        expect(Explain.evaluate(hand('10', '6'), up('10'), 'S', c).status).toBe('also');
        expect(Explain.evaluate(hand('10', '6'), up('10'), 'R', c).status).toBe('wrong');
    });

    it('a 3-card 16 vs 10 cannot surrender', () => {
        const r = Explain.evaluate(hand('5', '5', '6'), up('10'), 'H', ctx2);
        expect(r.best).toBe('H');
        expect(r.status).toBe('best');
    });

    it('surrender elsewhere is a mistake', () => {
        expect(Explain.evaluate(hand('10', '5'), up('6'), 'R', ctx2).status).toBe('wrong');
        expect(Explain.evaluate(hand('10', '7'), up('10'), 'R', ctx2).status).toBe('wrong');
    });

    it('17 vs A: Surrender best, Stand also fine; 18 vs A has no surrender', () => {
        expect(Explain.evaluate(hand('10', '7'), up('A'), 'R', ctx2).status).toBe('best');
        expect(Explain.evaluate(hand('10', '7'), up('A'), 'S', ctx2).status).toBe('also');
        expect(Explain.evaluate(hand('10', '8'), up('A'), 'R', ctx2).status).toBe('wrong');
    });
});

describe('doubling not allowed', () => {
    it('hard 11 with 3 cards: Hit is best, no Double', () => {
        const r = Explain.evaluate(hand('2', '3', '6'), up('6'), 'H', ctx2);
        expect(r.status).toBe('best');
        expect(r.because).toMatch(/first two cards/);
    });

    it('soft 18 vs 5 with 3 cards: Stand is best', () => {
        const r = Explain.evaluate(hand('A', '2', '5'), up('5'), 'S', ctx2);
        expect(r.status).toBe('best');
        expect(Explain.evaluate(hand('A', '2', '5'), up('5'), 'H', ctx2).status).toBe('wrong');
    });

    it('canDouble false on a 2-card hand falls back (chips)', () => {
        const noDouble = { canDouble: false, canSurrender: false };
        expect(Explain.evaluate(hand('5', '6'), up('6'), 'H', noDouble).status).toBe('best');
        expect(Explain.evaluate(hand('A', '7'), up('4'), 'S', noDouble).status).toBe('best');
        expect(Explain.evaluate(hand('A', '6'), up('4'), 'H', noDouble).status).toBe('best');
    });

    it('close-call alternatives do not apply once the fallback changes the play', () => {
        // Soft 18 vs 2 with no double: best is Stand; Hit is wrong, nothing "also".
        const r = Explain.evaluate(hand('A', '7'), up('2'), 'H', { canDouble: false, canSurrender: false });
        expect(r.best).toBe('S');
        expect(r.alsoFine).toEqual([]);
        expect(r.status).toBe('wrong');
    });
});

describe('hands outside the chart', () => {
    it('hard 19 stands with a because line and no cell', () => {
        const r = Explain.evaluate(hand('10', '9'), up('6'), 'S', ctx2);
        expect(r.cell).toBeNull();
        expect(r.status).toBe('best');
        expect(r.because.length).toBeGreaterThan(10);
    });
});

describe('drill uses the same judge', () => {
    function drillWith(h, dealer) {
        const d = new DrillMode();
        d.active = true;
        d.currentHand = h;
        d.currentDealerUpcard = dealer;
        d.currentHandType = Strategy.handType(h);
        d.currentOptimal = Strategy.getOptimalAction(h, dealer);
        return d;
    }

    it('also-fine counts as correct accuracy but not as best', () => {
        const d = drillWith(hand('10', '2'), up('4'));
        const r = d.answer('H');
        expect(r.status).toBe('also');
        expect(r.isClose).toBe(true);
        expect(d.stats.correct).toBe(1);
    });

    it('generates a hand that lands on the requested cell', () => {
        const d = new DrillMode();
        for (const cell of Progress.ALL_CELLS) {
            d.generateForCell(cell, Math.random);
            expect(Progress.cellOf(d.currentHand, d.currentDealerUpcard).key).toBe(cell.key);
        }
    });

    it('start with progress state targets unlocked cells only', () => {
        const d = new DrillMode();
        const state = Progress.fresh();
        for (let i = 0; i < 100; i++) {
            d.generateHand(state);
            const cell = Progress.cellOf(d.currentHand, d.currentDealerUpcard);
            expect(Progress.LEVEL_OF_CELL[cell.key]).toBe(1);
        }
    });
});
