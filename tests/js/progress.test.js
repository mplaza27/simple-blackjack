import { describe, it, expect } from 'vitest';
import { Card } from '../../static/js/card.js';
import { Hand } from '../../static/js/hand.js';
import { Progress } from '../../static/js/progress.js';

function hand(...ranks) {
    const h = new Hand();
    for (const r of ranks) h.addCard(new Card(r, '♠'));
    return h;
}
const up = (r) => new Card(r, '♥');

function feed(state, key, outcomes, opts) {
    let s = state;
    let last;
    for (const o of outcomes) {
        last = Progress.recordDecision(s, key, o, opts);
        s = last.state;
    }
    return { state: s, info: last.info };
}

/** Master every cell in the given level ids. */
function masterLevels(state, levelIds) {
    let s = state;
    for (const c of Progress.ALL_CELLS) {
        if (levelIds.includes(Progress.LEVEL_OF_CELL[c.key])) {
            s = feed(s, c.key, ['best', 'best']).state;
        }
    }
    return s;
}

describe('cells', () => {
    it('has 196 cells: 68 hard, 61 soft, 67 pair', () => {
        expect(Progress.totalCells()).toBe(196);
        expect(Progress.ALL_CELLS.filter((c) => c.kind === 'hard')).toHaveLength(68);
        expect(Progress.ALL_CELLS.filter((c) => c.kind === 'soft')).toHaveLength(61);
        expect(Progress.ALL_CELLS.filter((c) => c.kind === 'pair')).toHaveLength(67);
    });

    it('level sizes are 39, 61, 67 and 29 cells', () => {
        const sizes = [1, 2, 3, 4].map((id) => Progress.ALL_CELLS.filter((c) => Progress.LEVEL_OF_CELL[c.key] === id).length);
        expect(sizes).toEqual([39, 61, 67, 29]);
    });

    it('every chart spot (row x dealer) belongs to exactly one cell', () => {
        for (const kind of ['hard', 'soft', 'pair']) {
            for (const row of Progress.ROWS[kind]) {
                for (const d of Progress.DEALERS) {
                    const cell = Progress.cellAt(kind, row, d);
                    expect(cell, kind + row + d).not.toBeNull();
                    expect(cell.cols).toContain(d);
                    expect(Progress.CELL_BY_KEY[cell.key]).toBe(cell);
                }
            }
        }
        const covered = Progress.ALL_CELLS.reduce((n, c) => n + c.cols.length, 0);
        expect(covered).toBe(10 * 10 + 8 * 10 + 10 * 10); // 280 spots
    });

    it('merges hard 17, the tens pair and the 2-3 and 4-6 dealer groups', () => {
        expect(Progress.cellAt('hard', 17, '2').key).toBe('hard:17:2-10');
        expect(Progress.cellAt('hard', 17, '10')).toBe(Progress.cellAt('hard', 17, '2'));
        expect(Progress.cellAt('hard', 17, 'A').key).toBe('hard:17:A');
        expect(Progress.cellAt('pair', '10', '2').key).toBe('pair:10:2-4,7-A');
        expect(Progress.cellAt('pair', '10', 'A')).toBe(Progress.cellAt('pair', '10', '2'));
        expect(Progress.cellAt('pair', '10', '5').key).toBe('pair:10:5-6');
        expect(Progress.cellAt('hard', 14, '2').key).toBe('hard:14:2-3');
        expect(Progress.cellAt('hard', 14, '5').key).toBe('hard:14:4-6');
    });

    it('never merges spots whose chart play differs', () => {
        const Strategy = globalThis.Strategy;
        const tables = { hard: Strategy.HARD, soft: Strategy.SOFT, pair: Strategy.PAIRS };
        for (const c of Progress.ALL_CELLS) {
            const row = c.kind === 'hard' && c.row === 8 ? 8 : c.row;
            const plays = new Set(c.cols.map((d) => tables[c.kind][row][d]));
            expect(plays.size, c.key).toBe(1);
        }
    });

    it('every cell belongs to exactly one cell level', () => {
        for (const c of Progress.ALL_CELLS) {
            expect(Progress.LEVEL_OF_CELL[c.key]).toBeGreaterThanOrEqual(1);
            expect(Progress.LEVEL_OF_CELL[c.key]).toBeLessThanOrEqual(4);
        }
    });

    it('maps live hands to cells', () => {
        expect(Progress.cellOf(hand('10', '6'), up('10')).key).toBe('hard:16:10');
        expect(Progress.cellOf(hand('2', '3'), up('K')).key).toBe('hard:8:10');
        expect(Progress.cellOf(hand('10', '6'), up('2')).key).toBe('hard:16:2-3');
        expect(Progress.cellOf(hand('10', '6'), up('3')).key).toBe('hard:16:2-3');
        expect(Progress.cellOf(hand('10', '6'), up('5')).key).toBe('hard:16:4-6');
        expect(Progress.cellOf(hand('A', '7'), up('9')).key).toBe('soft:7:9');
        expect(Progress.cellOf(hand('10', '7'), up('4')).key).toBe('hard:17:2-10');
        expect(Progress.cellOf(hand('A', '6'), up('4')).key).toBe('soft:6:4-6');
        expect(Progress.cellOf(hand('8', '8'), up('A')).key).toBe('pair:8:A');
        expect(Progress.cellOf(hand('K', 'K'), up('5')).key).toBe('pair:10:5-6');
        expect(Progress.cellOf(hand('J', 'J'), up('6')).key).toBe('pair:10:5-6');
        expect(Progress.cellOf(hand('K', 'K'), up('9')).key).toBe('pair:10:2-4,7-A');
        // three-card hard 15 is the hard 15 cell
        expect(Progress.cellOf(hand('5', '5', '5'), up('6')).key).toBe('hard:15:4-6');
    });

    it('returns null for hands outside the chart', () => {
        expect(Progress.cellOf(hand('10', '9'), up('6'))).toBeNull(); // hard 19
        expect(Progress.cellOf(hand('A', '4', '6'), up('6'))).toBeNull(); // soft 21
    });
});

describe('mastery and streaks', () => {
    const KEY = 'hard:16:10';

    it('the mastery streak is 2 in a row', () => {
        expect(Progress.MASTERY_STREAK).toBe(2);
    });

    it('masters a cell after 2 best decisions in a row', () => {
        const { state, info } = feed(Progress.fresh(), KEY, ['best', 'best']);
        expect(Progress.isMastered(state, KEY)).toBe(true);
        expect(Progress.cellStatus(state, KEY)).toBe('mastered');
        expect(info.newlyMastered).toBe(true);
        expect(info.earned).toBe(true);
    });

    it('is not mastered after 1 decision', () => {
        const { state } = feed(Progress.fresh(), KEY, ['best']);
        expect(Progress.isMastered(state, KEY)).toBe(false);
        expect(Progress.cellStatus(state, KEY)).toBe('learning');
    });

    it('a wrong decision resets the cell streak', () => {
        const { state } = feed(Progress.fresh(), KEY, ['best', 'wrong', 'best']);
        expect(state.cells[KEY].s).toBe(1);
        expect(Progress.isMastered(state, KEY)).toBe(false);
    });

    it('a revealed hint resets the cell streak even when the move was right', () => {
        let s = feed(Progress.fresh(), KEY, ['best']).state;
        const r = Progress.recordDecision(s, KEY, 'best', { hint: true });
        expect(r.state.cells[KEY].s).toBe(0);
        expect(Progress.isMastered(r.state, KEY)).toBe(false);
        expect(r.info.hint).toBe(true);
    });

    it('a hinted best move does not extend the overall streak', () => {
        let s = feed(Progress.fresh(), KEY, ['best']).state;
        expect(s.streak).toBe(1);
        s = Progress.recordDecision(s, KEY, 'best', { hint: true }).state;
        expect(s.streak).toBe(1);
    });

    it('a wrong decision breaks the overall streak but keeps the best streak', () => {
        const { state } = feed(Progress.fresh(), KEY, ['best', 'best', 'best', 'wrong']);
        expect(state.streak).toBe(0);
        expect(state.bestStreak).toBe(3);
    });

    it('a hinted decision never earns mastery', () => {
        let s = feed(Progress.fresh(), KEY, ['best']).state;
        s = Progress.recordDecision(s, KEY, 'best', { hint: true }).state;
        s = Progress.recordDecision(s, KEY, 'best', { hint: true }).state;
        expect(Progress.isMastered(s, KEY)).toBe(false);
    });

    it('does not mutate the input state', () => {
        const s = Progress.fresh();
        const before = JSON.stringify(s);
        Progress.recordDecision(s, KEY, 'best');
        expect(JSON.stringify(s)).toBe(before);
    });

    it('ignores unknown cell keys and bad outcomes', () => {
        const s = Progress.fresh();
        expect(Progress.recordDecision(s, 'nope:1:2', 'best').info.ignored).toBe(true);
        expect(Progress.recordDecision(s, KEY, 'maybe').info.ignored).toBe(true);
    });
});

describe('earned mastery and needs review', () => {
    const KEY = 'hard:16:10';
    const earned = () => feed(Progress.fresh(), KEY, ['best', 'best']).state;

    it('a mistake keeps the cell earned and flags it for review', () => {
        const r = Progress.recordDecision(earned(), KEY, 'wrong');
        expect(Progress.isMastered(r.state, KEY)).toBe(true);
        expect(Progress.needsReview(r.state, KEY)).toBe(true);
        expect(Progress.cellStatus(r.state, KEY)).toBe('review');
        expect(r.info.needsReview).toBe(true);
        expect(r.info.earned).toBe(true);
        expect(r.state.cells[KEY].s).toBe(0);
    });

    it('a mistake does not lower the overall percent or the mastered count', () => {
        const s = masterLevels(Progress.fresh(), [1]);
        const before = Progress.overallPercent(s);
        const count = Progress.masteredCount(s);
        let t = s;
        for (const c of Progress.drillPool(s).slice(0, 20)) t = Progress.recordDecision(t, c.key, 'wrong').state;
        expect(Progress.overallPercent(t)).toBe(before);
        expect(Progress.masteredCount(t)).toBe(count);
        expect(Progress.reviewCount(t)).toBeGreaterThan(0);
    });

    it('the percent in the info never drops after a mistake', () => {
        const r = Progress.recordDecision(earned(), KEY, 'wrong');
        expect(r.info.percentAfter).toBe(r.info.percentBefore);
    });

    it('re-earning clears the review flag', () => {
        let s = Progress.recordDecision(earned(), KEY, 'wrong').state;
        s = Progress.recordDecision(s, KEY, 'best').state;
        expect(Progress.needsReview(s, KEY)).toBe(true); // one right is not enough
        const r = Progress.recordDecision(s, KEY, 'best');
        expect(Progress.needsReview(r.state, KEY)).toBe(false);
        expect(Progress.cellStatus(r.state, KEY)).toBe('mastered');
        expect(r.info.reEarned).toBe(true);
        expect(r.info.newlyMastered).toBe(false);
    });

    it('a mistake on a cell that was never earned does not flag review', () => {
        const r = Progress.recordDecision(Progress.fresh(), KEY, 'wrong');
        expect(Progress.needsReview(r.state, KEY)).toBe(false);
        expect(r.info.needsReview).toBe(false);
    });

    it('a hinted decision on an earned cell restarts its streak but is not a mistake', () => {
        const r = Progress.recordDecision(earned(), KEY, 'best', { hint: true });
        expect(Progress.needsReview(r.state, KEY)).toBe(false);
        expect(Progress.isMastered(r.state, KEY)).toBe(true);
        expect(r.state.cells[KEY].s).toBe(0);
    });

    it('an earned cell stays earned through many mistakes', () => {
        let s = earned();
        for (let i = 0; i < 5; i++) s = Progress.recordDecision(s, KEY, 'wrong').state;
        expect(Progress.isMastered(s, KEY)).toBe(true);
    });

    it('review cells are drilled more than any other cell', () => {
        let s = earned();
        s = Progress.recordDecision(s, KEY, 'wrong').state;
        const w = Progress.cellWeight(s, KEY);
        for (const c of Progress.ALL_CELLS) {
            if (c.key !== KEY) expect(w, c.key).toBeGreaterThan(Progress.cellWeight(s, c.key));
        }
    });

    it('review count counts only flagged cells', () => {
        let s = earned();
        expect(Progress.reviewCount(s)).toBe(0);
        s = Progress.recordDecision(s, KEY, 'wrong').state;
        expect(Progress.reviewCount(s)).toBe(1);
    });
});

describe('close calls: "also fine" never resets', () => {
    const KEY = 'hard:16:10';

    it('also-fine keeps the cell streak and overall streak', () => {
        let s = feed(Progress.fresh(), KEY, ['best']).state;
        const r = Progress.recordDecision(s, KEY, 'also');
        expect(r.state.cells[KEY].s).toBe(1);
        expect(r.state.streak).toBe(1);
    });

    it('also-fine does not advance mastery', () => {
        const { state } = feed(Progress.fresh(), KEY, ['best', 'also', 'also']);
        expect(Progress.isMastered(state, KEY)).toBe(false);
        expect(state.cells[KEY].s).toBe(1);
    });

    it('also-fine on a mastered cell keeps it mastered', () => {
        let s = feed(Progress.fresh(), KEY, ['best', 'best']).state;
        s = Progress.recordDecision(s, KEY, 'also').state;
        expect(Progress.isMastered(s, KEY)).toBe(true);
        expect(Progress.needsReview(s, KEY)).toBe(false);
    });

    it('also-fine does not clear a review flag', () => {
        let s = feed(Progress.fresh(), KEY, ['best', 'best', 'wrong']).state;
        s = Progress.recordDecision(s, KEY, 'also').state;
        expect(Progress.needsReview(s, KEY)).toBe(true);
    });

    it('also-fine still counts the cell as seen', () => {
        const s = Progress.recordDecision(Progress.fresh(), KEY, 'also').state;
        expect(Progress.cellStatus(s, KEY)).toBe('learning');
    });
});

describe('overall percent and rank', () => {
    it('starts at 0% and Rookie', () => {
        const s = Progress.fresh();
        expect(Progress.overallPercent(s)).toBe(0);
        expect(Progress.rankFor(0)).toBe('Rookie');
    });

    it('every cell counts equally', () => {
        let s = Progress.fresh();
        s = feed(s, 'hard:16:10', ['best', 'best']).state;
        s = feed(s, 'pair:A:4-6', ['best', 'best']).state;
        expect(Progress.masteredCount(s)).toBe(2);
        expect(Progress.overallPercent(s)).toBe(Math.floor((2 * 100) / 196));
    });

    it('is 100% only when every cell is mastered', () => {
        const all = masterLevels(Progress.fresh(), [1, 2, 3, 4]);
        expect(Progress.overallPercent(all)).toBe(100);
        expect(Progress.rankFor(100)).toBe('Master');
    });

    it('rank names rise with percent', () => {
        const names = [0, 10, 30, 50, 75, 95].map(Progress.rankFor);
        expect(names).toEqual(['Rookie', 'Regular', 'Sharp', 'Card Sharp', 'Pro', 'Master']);
        expect(Progress.rankFor(9)).toBe('Rookie');
    });
});

describe('level unlock gating', () => {
    it('only level 1 is unlocked at the start', () => {
        const levels = Progress.levelStatus(Progress.fresh());
        expect(levels.map((l) => l.unlocked)).toEqual([true, false, false, false, false]);
    });

    it('does not unlock level 2 below 90% of level 1', () => {
        // Level 1 has 39 cells. 35 mastered is 89.7%, just under 90%.
        let s = Progress.fresh();
        const cells = Progress.ALL_CELLS.filter((c) => Progress.LEVEL_OF_CELL[c.key] === 1);
        expect(cells).toHaveLength(39);
        for (const c of cells.slice(0, 35)) s = feed(s, c.key, ['best', 'best']).state;
        expect(s.maxLevel).toBe(1);
    });

    it('unlocks level 2 at 90% of level 1 and reports the level-up once', () => {
        let s = Progress.fresh();
        const cells = Progress.ALL_CELLS.filter((c) => Progress.LEVEL_OF_CELL[c.key] === 1);
        let levelUps = [];
        for (const c of cells.slice(0, 36)) {
            const r = feed(s, c.key, ['best', 'best']);
            s = r.state;
            if (r.info.levelUp) levelUps.push(r.info.levelUp);
        }
        expect(s.maxLevel).toBe(2);
        expect(levelUps).toEqual([2]);
        expect(Progress.levelStatus(s)[0].mastered).toBe(36);
    });

    it('does not re-lock after a mistake', () => {
        let s = masterLevels(Progress.fresh(), [1]);
        expect(s.maxLevel).toBe(2);
        for (const c of Progress.ALL_CELLS.filter((c) => Progress.LEVEL_OF_CELL[c.key] === 1)) {
            s = Progress.recordDecision(s, c.key, 'wrong').state;
        }
        expect(s.maxLevel).toBe(2);
    });

    it('a level-up is never undone by later mistakes, and the percent holds', () => {
        let s = masterLevels(Progress.fresh(), [1]);
        const pct = Progress.overallPercent(s);
        for (const c of Progress.ALL_CELLS) s = Progress.recordDecision(s, c.key, 'wrong').state;
        expect(s.maxLevel).toBe(2);
        expect(Progress.overallPercent(s)).toBe(pct);
        expect(Progress.levelStatus(s)[0].passed).toBe(true);
    });

    it('mastering level 3 cells early does not skip locked levels', () => {
        const s = masterLevels(Progress.fresh(), [3]);
        expect(s.maxLevel).toBe(1);
        expect(Progress.overallPercent(s)).toBeGreaterThan(0);
    });

    it('unlocks count basics after doubles and finishes it with count checks', () => {
        let s = masterLevels(Progress.fresh(), [1, 2, 3, 4]);
        expect(s.maxLevel).toBe(5);
        for (let i = 0; i < Progress.COUNT_GOAL; i++) s = Progress.recordCountCheck(s, true).state;
        const l5 = Progress.levelStatus(s)[4];
        expect(l5.complete).toBe(true);
        expect(l5.percent).toBe(100);
    });

    it('wrong count checks do not move level 5', () => {
        let s = Progress.recordCountCheck(Progress.fresh(), false).state;
        expect(s.count).toEqual({ correct: 0, total: 1 });
    });
});

describe('persistence', () => {
    function memoryStorage(initial) {
        const data = new Map(initial ? [[Progress.STORAGE_KEY, initial]] : []);
        return {
            getItem: (k) => (data.has(k) ? data.get(k) : null),
            setItem: (k, v) => data.set(k, String(v)),
            removeItem: (k) => data.delete(k),
        };
    }

    it('uses a versioned storage key', () => {
        expect(Progress.STORAGE_KEY).toMatch(/v2$/);
    });

    it('round-trips progress', () => {
        const store = memoryStorage();
        const s = feed(Progress.fresh(), 'soft:7:9', ['best', 'best']).state;
        expect(Progress.save(store, s)).toBe(true);
        const back = Progress.load(store);
        expect(back.cells['soft:7:9'].s).toBe(2);
        expect(back.cells['soft:7:9'].e).toBe(1);
        expect(back.streak).toBe(2);
    });

    it('loads fresh progress when nothing is stored', () => {
        expect(Progress.load(memoryStorage())).toEqual(Progress.fresh());
    });

    it.each([
        ['not json', '{oops'],
        ['null', 'null'],
        ['a number', '42'],
        ['an array', '[1,2]'],
        ['wrong version', JSON.stringify({ v: 99, cells: {} })],
        ['the old version', JSON.stringify({ v: 1, cells: { 'hard:16:10': { s: 3, n: 3 } } })],
        ['cells is a string', JSON.stringify({ v: 2, cells: 'x' })],
        ['cells is an array', JSON.stringify({ v: 2, cells: [] })],
    ])('corrupt data (%s) gives fresh progress and does not throw', (_name, text) => {
        expect(Progress.load(memoryStorage(text))).toEqual(Progress.fresh());
    });

    it('drops bad cells and clamps bad numbers but keeps good data', () => {
        const text = JSON.stringify({
            v: 2,
            cells: {
                'hard:16:10': { s: 2, n: 5, e: 1, r: 0 },
                'hard:15:10': { s: 'x', n: 1 },
                'bogus:1:1': { s: 3, n: 3 },
                'hard:14:10': { s: -5, n: 2.7 },
                'hard:13:10': null,
            },
            streak: 'abc',
            bestStreak: 1e9,
            maxLevel: 77,
            count: { correct: 50, total: 3 },
        });
        const s = Progress.load(memoryStorage(text));
        expect(s.cells['hard:16:10']).toEqual({ s: 2, n: 5, e: 1, r: 0 });
        expect(s.cells['hard:15:10']).toBeUndefined();
        expect(s.cells['bogus:1:1']).toBeUndefined();
        expect(s.cells['hard:14:10']).toEqual({ s: 0, n: 2, e: 0, r: 0 });
        expect(s.cells['hard:13:10']).toBeUndefined();
        expect(s.streak).toBe(0);
        expect(s.bestStreak).toBe(9999);
        expect(s.maxLevel).toBe(5);
        expect(s.count).toEqual({ correct: 3, total: 3 });
    });

    it('keeps the earned and review flags and repairs impossible ones', () => {
        const text = JSON.stringify({
            v: 2,
            cells: {
                'hard:16:10': { s: 0, n: 4, e: 1, r: 1 }, // earned, needs review
                'hard:15:10': { s: 0, n: 4, e: 0, r: 1 }, // review without earned: dropped
                'hard:14:10': { s: 2, n: 2, e: 0, r: 0 }, // streak at the threshold is earned
                'hard:13:10': { s: 2, n: 2, e: 1, r: 1 }, // streak at the threshold clears review
            },
        });
        const s = Progress.load(memoryStorage(text));
        expect(Progress.cellStatus(s, 'hard:16:10')).toBe('review');
        expect(Progress.cellStatus(s, 'hard:15:10')).toBe('learning');
        expect(Progress.isMastered(s, 'hard:14:10')).toBe(true);
        expect(Progress.cellStatus(s, 'hard:13:10')).toBe('mastered');
    });

    it('ignores prototype pollution keys', () => {
        const text = '{"v":2,"cells":{"__proto__":{"s":3,"n":3}},"maxLevel":1}';
        const s = Progress.load(memoryStorage(text));
        expect(Object.keys(s.cells)).toHaveLength(0);
        expect({}.s).toBeUndefined();
    });

    it('does not throw when storage throws or is missing', () => {
        const broken = {
            getItem() { throw new Error('denied'); },
            setItem() { throw new Error('full'); },
            removeItem() { throw new Error('denied'); },
        };
        expect(Progress.load(broken)).toEqual(Progress.fresh());
        expect(Progress.save(broken, Progress.fresh())).toBe(false);
        expect(() => Progress.clear(broken)).not.toThrow();
        expect(Progress.load(null)).toEqual(Progress.fresh());
        expect(Progress.save(null, Progress.fresh())).toBe(false);
    });

    it('clear removes saved progress', () => {
        const store = memoryStorage();
        Progress.save(store, feed(Progress.fresh(), 'soft:7:9', ['best']).state);
        Progress.clear(store);
        expect(Progress.load(store)).toEqual(Progress.fresh());
    });
});

describe('drill targeting', () => {
    it('only picks cells from unlocked levels', () => {
        const s = Progress.fresh();
        const pool = Progress.drillPool(s);
        expect(pool).toHaveLength(39);
        expect(pool.every((c) => Progress.LEVEL_OF_CELL[c.key] === 1)).toBe(true);
        let i = 0;
        const rng = () => (i++ % 100) / 100;
        for (let n = 0; n < 50; n++) {
            expect(Progress.LEVEL_OF_CELL[Progress.pickDrillCell(s, rng).key]).toBe(1);
        }
    });

    it('weights missed cells above untouched, and untouched above mastered', () => {
        let s = Progress.fresh();
        s = feed(s, 'hard:16:10', ['best', 'best']).state; // mastered
        s = feed(s, 'hard:15:10', ['wrong']).state; // missed
        s = feed(s, 'hard:14:2-3', ['best']).state; // on the way
        const w = (k) => Progress.cellWeight(s, k);
        expect(w('hard:15:10')).toBeGreaterThan(w('hard:12:2-3')); // missed > untouched
        expect(w('hard:12:2-3')).toBeGreaterThan(w('hard:16:10')); // untouched > mastered
        expect(w('hard:14:2-3')).toBeGreaterThan(w('hard:16:10'));
    });

    it('prefers weak cells over mastered ones in practice', () => {
        let s = Progress.fresh();
        for (const c of Progress.drillPool(s)) {
            if (c.row !== 12 && c.row !== 13) s = feed(s, c.key, ['best', 'best']).state;
        }
        // 31 of 39 level-1 cells mastered (79%): level 2 stays locked.
        expect(s.maxLevel).toBe(1);
        let seed = 12345;
        const rng = () => {
            seed = (seed * 1664525 + 1013904223) % 4294967296;
            return seed / 4294967296;
        };
        let weakPicks = 0;
        const N = 600;
        for (let n = 0; n < N; n++) {
            const c = Progress.pickDrillCell(s, rng);
            if (!Progress.isMastered(s, c.key)) weakPicks++;
        }
        // Weak cells are a small part of the pool but should be picked often.
        const pool = Progress.drillPool(s);
        const weakShare = pool.filter((c) => !Progress.isMastered(s, c.key)).length / pool.length;
        expect(weakPicks / N).toBeGreaterThan(weakShare * 1.5);
    });

    it('is deterministic with a fixed rng', () => {
        const s = Progress.fresh();
        expect(Progress.pickDrillCell(s, () => 0).key).toBe(Progress.drillPool(s)[0].key);
        const pool = Progress.drillPool(s);
        expect(Progress.pickDrillCell(s, () => 0.999999).key).toBe(pool[pool.length - 1].key);
    });
});
