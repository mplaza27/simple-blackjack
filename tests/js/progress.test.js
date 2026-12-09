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
            s = feed(s, c.key, ['best', 'best', 'best']).state;
        }
    }
    return s;
}

describe('cells', () => {
    it('has 280 cells: 100 hard, 80 soft, 100 pair', () => {
        expect(Progress.totalCells()).toBe(280);
        expect(Progress.ALL_CELLS.filter((c) => c.kind === 'hard')).toHaveLength(100);
        expect(Progress.ALL_CELLS.filter((c) => c.kind === 'soft')).toHaveLength(80);
        expect(Progress.ALL_CELLS.filter((c) => c.kind === 'pair')).toHaveLength(100);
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
        expect(Progress.cellOf(hand('A', '7'), up('9')).key).toBe('soft:7:9');
        expect(Progress.cellOf(hand('8', '8'), up('A')).key).toBe('pair:8:A');
        expect(Progress.cellOf(hand('K', 'K'), up('5')).key).toBe('pair:10:5');
        expect(Progress.cellOf(hand('J', 'J'), up('5')).key).toBe('pair:10:5');
        // three-card hard 15 is the hard 15 cell
        expect(Progress.cellOf(hand('5', '5', '5'), up('6')).key).toBe('hard:15:6');
    });

    it('returns null for hands outside the chart', () => {
        expect(Progress.cellOf(hand('10', '9'), up('6'))).toBeNull(); // hard 19
        expect(Progress.cellOf(hand('A', '4', '6'), up('6'))).toBeNull(); // soft 21
    });
});

describe('mastery and streaks', () => {
    const KEY = 'hard:16:10';

    it('masters a cell after 3 best decisions in a row', () => {
        const { state, info } = feed(Progress.fresh(), KEY, ['best', 'best', 'best']);
        expect(Progress.isMastered(state, KEY)).toBe(true);
        expect(Progress.cellStatus(state, KEY)).toBe('mastered');
        expect(info.newlyMastered).toBe(true);
    });

    it('is not mastered after 2 decisions', () => {
        const { state } = feed(Progress.fresh(), KEY, ['best', 'best']);
        expect(Progress.isMastered(state, KEY)).toBe(false);
        expect(Progress.cellStatus(state, KEY)).toBe('learning');
    });

    it('a wrong decision resets the cell streak', () => {
        const { state } = feed(Progress.fresh(), KEY, ['best', 'best', 'wrong', 'best', 'best']);
        expect(state.cells[KEY].s).toBe(2);
        expect(Progress.isMastered(state, KEY)).toBe(false);
    });

    it('a revealed hint resets the cell streak even when the move was right', () => {
        let s = feed(Progress.fresh(), KEY, ['best', 'best']).state;
        const r = Progress.recordDecision(s, KEY, 'best', { hint: true });
        expect(r.state.cells[KEY].s).toBe(0);
        expect(r.info.hint).toBe(true);
    });

    it('a hinted best move does not extend the overall streak', () => {
        let s = feed(Progress.fresh(), KEY, ['best', 'best']).state;
        expect(s.streak).toBe(2);
        s = Progress.recordDecision(s, KEY, 'best', { hint: true }).state;
        expect(s.streak).toBe(2);
    });

    it('a wrong decision breaks the overall streak but keeps the best streak', () => {
        const { state } = feed(Progress.fresh(), KEY, ['best', 'best', 'best', 'wrong']);
        expect(state.streak).toBe(0);
        expect(state.bestStreak).toBe(3);
    });

    it('a mastered cell loses mastery after a wrong decision', () => {
        let s = feed(Progress.fresh(), KEY, ['best', 'best', 'best']).state;
        const r = Progress.recordDecision(s, KEY, 'wrong');
        expect(r.info.lostMastery).toBe(true);
        expect(Progress.isMastered(r.state, KEY)).toBe(false);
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

describe('close calls: "also fine" never resets', () => {
    const KEY = 'hard:16:10';

    it('also-fine keeps the cell streak and overall streak', () => {
        let s = feed(Progress.fresh(), KEY, ['best', 'best']).state;
        const r = Progress.recordDecision(s, KEY, 'also');
        expect(r.state.cells[KEY].s).toBe(2);
        expect(r.state.streak).toBe(2);
    });

    it('also-fine does not advance mastery', () => {
        const { state } = feed(Progress.fresh(), KEY, ['best', 'best', 'also', 'also']);
        expect(Progress.isMastered(state, KEY)).toBe(false);
        expect(state.cells[KEY].s).toBe(2);
    });

    it('also-fine on a mastered cell keeps it mastered', () => {
        let s = feed(Progress.fresh(), KEY, ['best', 'best', 'best']).state;
        s = Progress.recordDecision(s, KEY, 'also').state;
        expect(Progress.isMastered(s, KEY)).toBe(true);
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
        s = feed(s, 'hard:16:10', ['best', 'best', 'best']).state;
        s = feed(s, 'pair:A:5', ['best', 'best', 'best']).state;
        expect(Progress.masteredCount(s)).toBe(2);
        expect(Progress.overallPercent(s)).toBe(Math.floor((2 * 100) / 280));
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
        // Level 1 has 60 cells. 53 mastered is 88%.
        let s = Progress.fresh();
        const cells = Progress.ALL_CELLS.filter((c) => Progress.LEVEL_OF_CELL[c.key] === 1);
        expect(cells).toHaveLength(60);
        for (const c of cells.slice(0, 53)) s = feed(s, c.key, ['best', 'best', 'best']).state;
        expect(s.maxLevel).toBe(1);
    });

    it('unlocks level 2 at 90% of level 1 and reports the level-up once', () => {
        let s = Progress.fresh();
        const cells = Progress.ALL_CELLS.filter((c) => Progress.LEVEL_OF_CELL[c.key] === 1);
        let levelUps = [];
        for (const c of cells.slice(0, 54)) {
            const r = feed(s, c.key, ['best', 'best', 'best']);
            s = r.state;
            if (r.info.levelUp) levelUps.push(r.info.levelUp);
        }
        expect(s.maxLevel).toBe(2);
        expect(levelUps).toEqual([2]);
    });

    it('does not re-lock after a mistake', () => {
        let s = masterLevels(Progress.fresh(), [1]);
        expect(s.maxLevel).toBe(2);
        for (const c of Progress.ALL_CELLS.filter((c) => Progress.LEVEL_OF_CELL[c.key] === 1)) {
            s = Progress.recordDecision(s, c.key, 'wrong').state;
        }
        expect(s.maxLevel).toBe(2);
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
        expect(Progress.STORAGE_KEY).toMatch(/v1$/);
    });

    it('round-trips progress', () => {
        const store = memoryStorage();
        const s = feed(Progress.fresh(), 'soft:7:9', ['best', 'best']).state;
        expect(Progress.save(store, s)).toBe(true);
        const back = Progress.load(store);
        expect(back.cells['soft:7:9'].s).toBe(2);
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
        ['cells is a string', JSON.stringify({ v: 1, cells: 'x' })],
        ['cells is an array', JSON.stringify({ v: 1, cells: [] })],
    ])('corrupt data (%s) gives fresh progress and does not throw', (_name, text) => {
        expect(Progress.load(memoryStorage(text))).toEqual(Progress.fresh());
    });

    it('drops bad cells and clamps bad numbers but keeps good data', () => {
        const text = JSON.stringify({
            v: 1,
            cells: {
                'hard:16:10': { s: 3, n: 5 },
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
        expect(s.cells['hard:16:10']).toEqual({ s: 3, n: 5 });
        expect(s.cells['hard:15:10']).toBeUndefined();
        expect(s.cells['bogus:1:1']).toBeUndefined();
        expect(s.cells['hard:14:10']).toEqual({ s: 0, n: 2 });
        expect(s.cells['hard:13:10']).toBeUndefined();
        expect(s.streak).toBe(0);
        expect(s.bestStreak).toBe(9999);
        expect(s.maxLevel).toBe(5);
        expect(s.count).toEqual({ correct: 3, total: 3 });
    });

    it('ignores prototype pollution keys', () => {
        const text = '{"v":1,"cells":{"__proto__":{"s":3,"n":3}},"maxLevel":1}';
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
        expect(pool).toHaveLength(60);
        expect(pool.every((c) => Progress.LEVEL_OF_CELL[c.key] === 1)).toBe(true);
        let i = 0;
        const rng = () => (i++ % 100) / 100;
        for (let n = 0; n < 50; n++) {
            expect(Progress.LEVEL_OF_CELL[Progress.pickDrillCell(s, rng).key]).toBe(1);
        }
    });

    it('weights missed cells above untouched, and untouched above mastered', () => {
        let s = Progress.fresh();
        s = feed(s, 'hard:16:10', ['best', 'best', 'best']).state; // mastered
        s = feed(s, 'hard:15:10', ['wrong']).state; // missed
        s = feed(s, 'hard:14:10', ['best']).state; // on the way
        const w = (k) => Progress.cellWeight(s, k);
        expect(w('hard:15:10')).toBeGreaterThan(w('hard:12:2')); // missed > untouched
        expect(w('hard:12:2')).toBeGreaterThan(w('hard:16:10')); // untouched > mastered
        expect(w('hard:14:10')).toBeGreaterThan(w('hard:16:10'));
    });

    it('prefers weak cells over mastered ones in practice', () => {
        let s = Progress.fresh();
        for (const c of Progress.drillPool(s)) {
            if (c.row !== 12) s = feed(s, c.key, ['best', 'best', 'best']).state;
        }
        // 50 of 60 level-1 cells mastered (83%): level 2 stays locked.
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
