import { describe, it, expect } from 'vitest';
import { Card } from '../../static/js/card.js';
import { Hand } from '../../static/js/hand.js';
import { Strategy } from '../../static/js/strategy.js';
import { Progress } from '../../static/js/progress.js';
import { CloseCalls } from '../../static/js/closecalls.js';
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

/** The raw spot key of a cell member, e.g. "hard:12:5" for the cell hard:12:5-6. */
function rawKey(cell, dealer) {
    return cell.kind + ':' + cell.row + ':' + (dealer || cell.cols[0]);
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
    function parse(key) {
        const [kind, row, dealer] = key.split(':');
        return { kind, row: kind === 'pair' ? row : Number(row), dealer };
    }

    it('only references real spots', () => {
        for (const key of Object.keys(Explain.CLOSE_CALLS)) {
            const { kind, row, dealer } = parse(key);
            expect(Progress.cellAt(kind, row, dealer), key).not.toBeNull();
        }
    });

    it('base plays match the strategy table', () => {
        for (const [key, cc] of Object.entries(Explain.CLOSE_CALLS)) {
            const { kind, row, dealer } = parse(key);
            const cell = Progress.cellAt(kind, row, dealer);
            const h = handFor(cell);
            expect(Strategy.getOptimalAction(h, up(dealer)), key).toBe(cc.base);
        }
    });

    it('covers the examples from the brief', () => {
        for (const key of ['hard:16:10', 'soft:7:2', 'hard:11:A', 'pair:9:7']) {
            expect(Explain.isCloseCall(key), key).toBe(true);
        }
    });

    it('soft 18 vs 9, 10 and A are not close calls', () => {
        for (const d of ['9', '10', 'A']) expect(Explain.isCloseCall('soft:7:' + d), d).toBe(false);
    });

    it('every why/other text is at most two short sentences', () => {
        for (const [key, cc] of Object.entries(Explain.CLOSE_CALLS)) {
            expect(sentences(cc.why), key + ' why').toBeLessThanOrEqual(2);
            expect(sentences(cc.why), key + ' why').toBeGreaterThan(0);
            expect(sentences(cc.other), key + ' other').toBeLessThanOrEqual(2);
        }
    });

    it('is the table the judge reads', () => {
        expect(Explain.CLOSE_CALLS).toEqual(CloseCalls.TABLE);
    });
});

describe('merged cells are identical inside', () => {
    it('every member of a cell has the same best, also-fine, because and card', () => {
        const ctx = { canDouble: true, canSurrender: true };
        for (const cell of Progress.ALL_CELLS) {
            if (cell.cols.length < 2) continue;
            const h = handFor(cell);
            const first = Explain.evaluate(h, up(cell.cols[0]), 'S', ctx);
            for (const d of cell.cols.slice(1)) {
                const ev = Explain.evaluate(h, up(d), 'S', ctx);
                expect(ev.best, cell.key + ' vs ' + d).toBe(first.best);
                expect(ev.alsoFine, cell.key + ' vs ' + d).toEqual(first.alsoFine);
                expect(ev.because, cell.key + ' vs ' + d).toBe(first.because);
                expect(ev.card, cell.key + ' vs ' + d).toEqual(first.card);
                expect(ev.key, cell.key + ' vs ' + d).toBe(cell.key);
            }
        }
    });

    it('also without the surrender option and without doubling', () => {
        for (const ctx of [{ canDouble: false, canSurrender: false }, { canDouble: true, canSurrender: false }]) {
            for (const cell of Progress.ALL_CELLS) {
                if (cell.cols.length < 2) continue;
                const h = handFor(cell);
                const first = Explain.evaluate(h, up(cell.cols[0]), 'S', ctx);
                for (const d of cell.cols.slice(1)) {
                    const ev = Explain.evaluate(h, up(d), 'S', ctx);
                    expect(ev.best, cell.key + ' vs ' + d).toBe(first.best);
                    expect(ev.because, cell.key + ' vs ' + d).toBe(first.because);
                }
            }
        }
    });

    it('close-call entries inside one cell are the same object', () => {
        for (const cell of Progress.ALL_CELLS) {
            const first = CloseCalls.get(rawKey(cell));
            for (const d of cell.cols) expect(CloseCalls.get(rawKey(cell, d)), cell.key + ' ' + d).toBe(first);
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

    it('soft 18 vs 9/10/A: Hit is best and Stand is wrong, not "also fine"', () => {
        for (const d of ['9', '10', 'K', 'A']) {
            const hit = Explain.evaluate(hand('A', '7'), up(d), 'H', ctx2);
            expect(hit.status, d).toBe('best');
            expect(hit.closeCall, d).toBe(false);
            expect(hit.card, d).toBeNull();
            expect(Explain.evaluate(hand('A', '7'), up(d), 'S', ctx2).status, d).toBe('wrong');
        }
    });

    it('hard 13 vs 2: Stand is best and Hit is wrong', () => {
        expect(Explain.evaluate(hand('10', '3'), up('2'), 'S', ctx2).status).toBe('best');
        expect(Explain.evaluate(hand('10', '3'), up('2'), 'H', ctx2).status).toBe('wrong');
    });

    it('hard 12 vs 4: Stand is best and Hit is also fine', () => {
        expect(Explain.evaluate(hand('10', '2'), up('4'), 'S', ctx2).status).toBe('best');
        expect(Explain.evaluate(hand('10', '2'), up('4'), 'H', ctx2).status).toBe('also');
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
            const dealer = up(cell.cols[cell.cols.length - 1]);
            const ev = Explain.evaluate(h, dealer, 'S', noSurrender);
            expect(Explain.evaluate(h, dealer, ev.best, noSurrender).status, cell.key).toBe('best');
            for (const a of ev.alsoFine) {
                expect(CloseCalls.get(rawKey(cell)), cell.key).not.toBeNull();
                expect(Explain.evaluate(h, dealer, a, noSurrender).status).toBe('also');
            }
            if (!Explain.isCloseCall(rawKey(cell))) expect(ev.alsoFine, cell.key).toEqual([]);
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

    it('8,8 vs A: Surrender is best, Split is also fine, Hit and Stand are wrong', () => {
        const h = hand('8', '8');
        expect(Explain.evaluate(h, up('A'), 'R', ctx2).status).toBe('best');
        expect(Explain.evaluate(h, up('A'), 'P', ctx2).status).toBe('also');
        expect(Explain.evaluate(h, up('A'), 'H', ctx2).status).toBe('wrong');
        expect(Explain.evaluate(h, up('A'), 'S', ctx2).status).toBe('wrong');
    });

    it('8,8 vs A without surrender: Split is best and Surrender is wrong', () => {
        const c = { canDouble: true, canSurrender: false };
        expect(Explain.evaluate(hand('8', '8'), up('A'), 'P', c).status).toBe('best');
        expect(Explain.evaluate(hand('8', '8'), up('A'), 'R', c).status).toBe('wrong');
    });

    it('8,8 vs 10 has no surrender: Split is best and Surrender is wrong', () => {
        expect(Explain.evaluate(hand('8', '8'), up('10'), 'P', ctx2).status).toBe('best');
        expect(Explain.evaluate(hand('8', '8'), up('10'), 'R', ctx2).status).toBe('wrong');
    });

    it('every surrender spot lists the table play as also fine', () => {
        for (const [key, cc] of Object.entries(Explain.CLOSE_CALLS)) {
            if (!cc.surrender) continue;
            const [kind, row, dealer] = key.split(':');
            const cell = Progress.cellAt(kind, kind === 'pair' ? row : Number(row), dealer);
            const ev = Explain.evaluate(handFor(cell), up(dealer), null, ctx2);
            expect(ev.best, key).toBe('R');
            expect(ev.alsoFine, key).toContain(cc.base);
        }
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

    it('chips block: the reason says chips, not first two cards', () => {
        const chips = { canDouble: false, doubleBlock: 'chips', canSurrender: false };
        const r = Explain.evaluate(hand('5', '6'), up('6'), 'H', chips);
        expect(r.because).toMatch(/enough chips/);
        expect(r.because).not.toMatch(/first two cards/);
        const soft = Explain.evaluate(hand('A', '7'), up('4'), 'S', chips);
        expect(soft.because).toMatch(/enough chips/);
        expect(soft.because).toMatch(/Stand instead/);
    });

    it('cards block: the reason says first two cards', () => {
        const cards = { canDouble: false, doubleBlock: 'cards', canSurrender: false };
        const r = Explain.evaluate(hand('2', '3', '6'), up('6'), 'H', cards);
        expect(r.because).toMatch(/first two cards/);
    });

    it('a 3-card hand ignores a chips block (it can never double)', () => {
        const chips = { canDouble: false, doubleBlock: 'chips', canSurrender: false };
        const r = Explain.evaluate(hand('2', '3', '6'), up('6'), 'H', chips);
        expect(r.because).toMatch(/first two cards/);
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

describe('because texts', () => {
    it('never calls a 7 a weak dealer card', () => {
        const ctx = { canDouble: true, canSurrender: true };
        for (const cell of Progress.ALL_CELLS) {
            const ev = Explain.evaluate(handFor(cell), up(cell.cols[0]), null, ctx);
            const text = ev.because + ' ' + (ev.card ? ev.card.why + ' ' + ev.card.other : '');
            if (cell.cols.includes('7') && !cell.cols.some((d) => d !== '7')) {
                expect(ev.because, cell.key).not.toMatch(/(?<!not )weak enough|dealer is weak|weak dealer|very weak/i);
            }
            expect(text, cell.key).not.toMatch(/\b(a|the) 7 is (a )?weak/i);
        }
        const r = Explain.evaluate(hand('7', '7'), up('7'), 'P', ctx);
        expect(r.because).toBe('Against a 7, two new hands beat one weak total.');
    });

    it('does not state a rule that is false for the soft 18 spots', () => {
        const ev = Explain.evaluate(hand('A', '7'), up('A'), 'H', { canDouble: true, canSurrender: true });
        expect(ev.because).not.toMatch(/Stand is good enough against/);
        expect(ev.because).toMatch(/Hit/);
        const stand = Explain.evaluate(hand('A', '7'), up('7'), 'S', { canDouble: true, canSurrender: true });
        expect(stand.because).toMatch(/7 or 8/);
    });
});

describe('Why cards agree with the Illustrious 18 data', () => {
    // Close calls whose text names a true count but that have no I18 entry.
    // The text is qualitative and makes no index claim.
    const NO_ENTRY = ['hard:13:2'];

    function entryFor(rawKeyStr) {
        const [kind, row, dealer] = rawKeyStr.split(':');
        const hand = kind === 'pair' ? 'Pair ' + row : kind === 'hard' ? 'Hard ' + row : null;
        const want = kind === 'pair' && row === '10' ? '10-10' : hand;
        return Strategy.ILLUSTRIOUS_18.find((d) => d.hand === want && d.dealer === dealer) || null;
    }

    it('every close-call text that names a true count has a matching entry', () => {
        for (const [key, cc] of Object.entries(Explain.CLOSE_CALLS)) {
            const text = cc.other || '';
            if (!/true count/.test(text)) continue;
            if (NO_ENTRY.includes(key)) continue;
            const dev = entryFor(key);
            expect(dev, key).not.toBeNull();
            // The deviation direction in the text matches the data.
            if (dev.when === 'lt') expect(text, key).toMatch(/negative/);
            else expect(text, key).toMatch(/high|zero or higher|higher/);
            // And the entry's basic play is the table play.
            expect(dev.basic, key).toBe(cc.base);
        }
    });

    it('a text that names a negative count has an "lt" entry or none at all', () => {
        for (const [key, cc] of Object.entries(Explain.CLOSE_CALLS)) {
            if (!/negative true count/.test(cc.other || '')) continue;
            const dev = entryFor(key);
            if (dev) expect(dev.when, key).toBe('lt');
        }
    });

    it('the Coach deviation and the Why text agree at every I18 spot', () => {
        for (const dev of Strategy.ILLUSTRIOUS_18) {
            if (dev.hand === 'Insurance') continue;
            const h = dev.hand === '10-10' ? hand('K', 'K') : handForHard(Number(dev.hand.split(' ')[1]));
            const hit = Strategy.getDeviation(h, up(dev.dealer), dev.when === 'lt' ? dev.index - 1 : dev.index);
            expect(hit && hit.id, dev.hand + ' vs ' + dev.dealer).toBe(dev.id);
            const off = Strategy.getDeviation(h, up(dev.dealer), dev.when === 'lt' ? dev.index : dev.index - 1);
            expect(off, dev.hand + ' vs ' + dev.dealer + ' off side').toBeNull();
        }
    });

    function handForHard(total) {
        for (let r1 = 2; r1 <= 10; r1++) {
            const r2 = total - r1;
            if (r2 >= 2 && r2 <= 10 && r1 !== r2) return hand(String(r1), String(r2));
        }
        throw new Error('no hand');
    }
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

    it('generates a hand that lands on the requested cell, for every dealer in a merged cell', () => {
        const d = new DrillMode();
        const seen = {};
        for (const cell of Progress.ALL_CELLS) {
            for (let n = 0; n < 12; n++) {
                d.generateForCell(cell, Math.random);
                expect(Progress.cellOf(d.currentHand, d.currentDealerUpcard).key).toBe(cell.key);
                (seen[cell.key] = seen[cell.key] || new Set()).add(Strategy.dealerKey(d.currentDealerUpcard));
            }
        }
        // A merged cell can show any of its dealer cards.
        let step = 0;
        const rng = () => (step++ % 7) / 7;
        const cell = Progress.cellAt('hard', 17, '2');
        const dealers = new Set();
        for (let n = 0; n < 40; n++) {
            d.generateForCell(cell, rng);
            dealers.add(Strategy.dealerKey(d.currentDealerUpcard));
        }
        expect(dealers.size).toBeGreaterThan(3);
        for (const k of dealers) expect(cell.cols).toContain(k);
    });

    it('an unknown action records nothing and gives no result', () => {
        const d = drillWith(hand('10', '2'), up('4'));
        expect(d.answer('X')).toBeNull();
        expect(d.answer(undefined)).toBeNull();
        expect(d.stats.total).toBe(0);
        expect(d.history).toHaveLength(0);
    });

    it('surrender is a valid drill answer and is judged', () => {
        const d = drillWith(hand('10', '6'), up('10'));
        expect(d.answer('R').status).toBe('best');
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

describe('spotNote after a hint on an earned cell', () => {
    const base = { ignored: false, hint: false, outcome: 'best', needsReview: false, earned: true, streakAfter: 2 };

    it('a wrong move after a hint on an earned cell says needs review', () => {
        const note = Explain.spotNote({ ...base, hint: true, outcome: 'wrong', needsReview: true });
        expect(note).toMatch(/needs review/);
        expect(note).not.toMatch(/used the hint/);
    });

    it('a hint with a fine move still says the spot starts over', () => {
        expect(Explain.spotNote({ ...base, hint: true, outcome: 'best' })).toMatch(/used the hint/);
    });

    it('is the note the real progress logic produces', () => {
        let state = Progress.fresh();
        const key = 'hard:12:5-6';
        for (let i = 0; i < Progress.MASTERY_STREAK; i++) state = Progress.recordDecision(state, key, 'best', { hint: false }).state;
        const r = Progress.recordDecision(state, key, 'wrong', { hint: true });
        expect(r.info.needsReview).toBe(true);
        expect(Explain.spotNote(r.info)).toMatch(/needs review/);
    });
});
