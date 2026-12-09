/**
 * Learning progress — pure logic, no DOM.
 *
 * Basic strategy is split into "cells": one per (hand type x row x dealer
 * upcard). A cell is MASTERED after MASTERY_STREAK correct decisions in a row
 * with no hint. A wrong decision or a revealed hint resets that cell's streak.
 * "Also fine" decisions (close calls) change nothing.
 *
 * State is plain JSON so it can be persisted in localStorage.
 */

if (typeof require !== 'undefined') {
    if (typeof Strategy === 'undefined') {
        globalThis.Strategy = require('./strategy.js').Strategy;
    }
}

const Progress = (() => {
    const VERSION = 1;
    const STORAGE_KEY = 'bj-learn-progress-v1';
    const MASTERY_STREAK = 3;
    const UNLOCK_PERCENT = 90;
    const COUNT_GOAL = 5; // correct count checks needed to finish the count level
    const MAX_STREAK = 99;

    const DEALERS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'A'];
    const HARD_ROWS = [8, 9, 10, 11, 12, 13, 14, 15, 16, 17]; // 8 means "8 or less"
    const SOFT_ROWS = [2, 3, 4, 5, 6, 7, 8, 9]; // Ace plus this card
    const PAIR_ROWS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'A'];

    const ROWS = { hard: HARD_ROWS, soft: SOFT_ROWS, pair: PAIR_ROWS };

    function cellKey(kind, row, col) {
        return kind + ':' + row + ':' + col;
    }

    const ALL_CELLS = [];
    for (const kind of ['hard', 'soft', 'pair']) {
        for (const row of ROWS[kind]) {
            for (const col of DEALERS) {
                ALL_CELLS.push({ kind, row, col, key: cellKey(kind, row, col) });
            }
        }
    }
    const CELL_BY_KEY = {};
    for (const c of ALL_CELLS) CELL_BY_KEY[c.key] = c;

    function rowLabel(kind, row) {
        if (kind === 'hard') return row === 8 ? '8-' : String(row);
        if (kind === 'soft') return 'A' + row;
        return row === '10' ? 'TT' : row + row;
    }

    function cellLabel(cell) {
        const dealer = cell.col === 'A' ? 'Ace' : cell.col;
        if (cell.kind === 'hard') {
            return (cell.row === 8 ? 'Hard 8 or less' : 'Hard ' + cell.row) + ' vs ' + dealer;
        }
        if (cell.kind === 'soft') {
            return 'Soft ' + (11 + cell.row) + ' (A,' + cell.row + ') vs ' + dealer;
        }
        const pairName = cell.row === '10' ? 'Ten-value pair' : 'Pair of ' + (cell.row === 'A' ? 'Aces' : cell.row + 's');
        return pairName + ' vs ' + dealer;
    }

    // ── Levels ──

    const LEVELS = [
        {
            id: 1, name: 'Stiff Hands', kind: 'cells',
            goal: 'Hard 12 to 17. Learn when to hit and when to stand.',
            match: (c) => c.kind === 'hard' && c.row >= 12,
        },
        {
            id: 2, name: 'Soft Hands', kind: 'cells',
            goal: 'Hands with an Ace. You cannot bust on one card.',
            match: (c) => c.kind === 'soft',
        },
        {
            id: 3, name: 'Pairs', kind: 'cells',
            goal: 'Pairs. Learn when to split and when to keep them.',
            match: (c) => c.kind === 'pair',
        },
        {
            id: 4, name: 'Doubles', kind: 'cells',
            goal: 'Hard 8 or less, 9, 10 and 11. Learn when to double.',
            match: (c) => c.kind === 'hard' && c.row <= 11,
        },
        {
            id: 5, name: 'Count Basics', kind: 'count',
            goal: 'Keep the Hi-Lo count. Get ' + COUNT_GOAL + ' count checks right.',
            match: () => false,
        },
    ];

    const LEVEL_OF_CELL = {};
    for (const c of ALL_CELLS) {
        const lv = LEVELS.find((l) => l.kind === 'cells' && l.match(c));
        LEVEL_OF_CELL[c.key] = lv ? lv.id : 0;
    }

    const RANKS = [
        { min: 0, name: 'Rookie' },
        { min: 10, name: 'Regular' },
        { min: 30, name: 'Sharp' },
        { min: 50, name: 'Card Sharp' },
        { min: 75, name: 'Pro' },
        { min: 95, name: 'Master' },
    ];

    function rankFor(percent) {
        let rank = RANKS[0];
        for (const r of RANKS) {
            if (percent >= r.min) rank = r;
        }
        return rank.name;
    }

    // ── Mapping a live hand to a cell ──

    /**
     * Map a hand + dealer upcard to its strategy cell, or null when the hand
     * is not part of the chart (hard 18+, soft 21, etc.).
     */
    function cellOf(hand, dealerUpcard) {
        const col = Strategy.dealerKey(dealerUpcard);
        if (!col || DEALERS.indexOf(col) < 0) return null;
        const type = Strategy.handType(hand);
        let kind, row;
        if (type === 'pair') {
            kind = 'pair';
            const rank = hand.cards[0].rank;
            row = ['10', 'J', 'Q', 'K'].indexOf(rank) >= 0 ? '10' : rank;
        } else if (type === 'soft') {
            kind = 'soft';
            row = hand.score() - 11;
        } else {
            kind = 'hard';
            const total = hand.score();
            row = total < 8 ? 8 : total;
        }
        return CELL_BY_KEY[cellKey(kind, row, col)] || null;
    }

    // ── State ──

    function fresh() {
        return {
            v: VERSION,
            cells: {},
            streak: 0,
            bestStreak: 0,
            maxLevel: 1,
            count: { correct: 0, total: 0 },
        };
    }

    function clone(state) {
        return JSON.parse(JSON.stringify(state));
    }

    function isMastered(state, key) {
        const c = state.cells[key];
        return !!c && c.s >= MASTERY_STREAK;
    }

    /** 'mastered' | 'learning' | 'untouched' */
    function cellStatus(state, key) {
        const c = state.cells[key];
        if (!c || c.n === 0) return 'untouched';
        return c.s >= MASTERY_STREAK ? 'mastered' : 'learning';
    }

    function masteredCount(state) {
        let n = 0;
        for (const c of ALL_CELLS) if (isMastered(state, c.key)) n++;
        return n;
    }

    function totalCells() {
        return ALL_CELLS.length;
    }

    /** Overall % of basic strategy learned. Every cell counts equally. */
    function overallPercent(state) {
        return Math.floor((masteredCount(state) * 100) / ALL_CELLS.length);
    }

    function levelProgress(state, level) {
        let mastered = 0;
        let total = 0;
        if (level.kind === 'count') {
            total = COUNT_GOAL;
            mastered = Math.min(state.count.correct, COUNT_GOAL);
        } else {
            for (const c of ALL_CELLS) {
                if (LEVEL_OF_CELL[c.key] !== level.id) continue;
                total++;
                if (isMastered(state, c.key)) mastered++;
            }
        }
        return {
            id: level.id,
            name: level.name,
            goal: level.goal,
            mastered,
            total,
            percent: Math.floor((mastered * 100) / total),
            unlocked: level.id <= state.maxLevel,
            complete: mastered === total,
            // Unlock the next level at ~90% of this one.
            passed: mastered * 100 >= total * UNLOCK_PERCENT,
        };
    }

    function levelStatus(state) {
        return LEVELS.map((l) => levelProgress(state, l));
    }

    /**
     * Unlock levels while the highest unlocked level is ~90% mastered.
     * Unlocks are sticky: a later mistake never re-locks a level.
     * Mutates the given (already cloned) state. Returns the new level id if
     * the player levelled up, otherwise null.
     */
    function applyUnlocks(state) {
        const before = state.maxLevel;
        while (state.maxLevel < LEVELS.length) {
            const cur = levelProgress(state, LEVELS[state.maxLevel - 1]);
            if (!cur.passed) break;
            state.maxLevel++;
        }
        return state.maxLevel > before ? state.maxLevel : null;
    }

    /**
     * Record one strategy decision.
     * outcome: 'best' | 'also' | 'wrong'
     * opts.hint: true if the hint/coach was revealed for this decision.
     * Returns { state, info } and never mutates the input state.
     */
    function recordDecision(state, key, outcome, opts) {
        const hint = !!(opts && opts.hint);
        const next = clone(state);
        const info = {
            key,
            outcome,
            hint,
            ignored: false,
            streakBefore: 0,
            streakAfter: 0,
            newlyMastered: false,
            lostMastery: false,
            levelUp: null,
            percentBefore: overallPercent(state),
            percentAfter: 0,
            globalStreak: next.streak,
        };

        if (!CELL_BY_KEY[key] || ['best', 'also', 'wrong'].indexOf(outcome) < 0) {
            info.ignored = true;
            info.percentAfter = info.percentBefore;
            return { state: next, info };
        }

        const cell = next.cells[key] || { s: 0, n: 0 };
        info.streakBefore = cell.s;
        const wasMastered = cell.s >= MASTERY_STREAK;
        cell.n += 1;

        if (outcome === 'wrong') {
            cell.s = 0;
            next.streak = 0;
        } else if (hint) {
            // A revealed hint always resets the cell streak. It never extends
            // the overall streak, and it does not break it if the move was fine.
            cell.s = 0;
        } else if (outcome === 'best') {
            cell.s = Math.min(cell.s + 1, MAX_STREAK);
            next.streak = Math.min(next.streak + 1, 9999);
            if (next.streak > next.bestStreak) next.bestStreak = next.streak;
        }
        // outcome === 'also' without hint: nothing changes.

        next.cells[key] = cell;
        info.streakAfter = cell.s;
        info.newlyMastered = !wasMastered && cell.s >= MASTERY_STREAK;
        info.lostMastery = wasMastered && cell.s < MASTERY_STREAK;
        info.levelUp = applyUnlocks(next);
        info.percentAfter = overallPercent(next);
        info.globalStreak = next.streak;
        return { state: next, info };
    }

    /** Record one answered count check. */
    function recordCountCheck(state, correct) {
        const next = clone(state);
        next.count.total += 1;
        if (correct) next.count.correct += 1;
        return { state: next };
    }

    // ── Drill targeting ──

    /** Weight for picking a cell in drill mode: weak cells are picked more. */
    function cellWeight(state, key) {
        const c = state.cells[key];
        if (!c || c.n === 0) return 4; // untouched
        if (c.s >= MASTERY_STREAK) return 1; // mastered, keep warm
        if (c.s === 0) return 8; // missed or hinted recently
        return 5; // on the way
    }

    /** Cells that belong to an unlocked level (level 5 has no cells). */
    function drillPool(state) {
        return ALL_CELLS.filter((c) => LEVEL_OF_CELL[c.key] > 0 && LEVEL_OF_CELL[c.key] <= state.maxLevel);
    }

    /** Pick a drill cell, preferring weak cells. rng returns [0,1). */
    function pickDrillCell(state, rng) {
        const random = rng || Math.random;
        const pool = drillPool(state);
        let total = 0;
        for (const c of pool) total += cellWeight(state, c.key);
        let r = random() * total;
        for (const c of pool) {
            r -= cellWeight(state, c.key);
            if (r < 0) return c;
        }
        return pool[pool.length - 1];
    }

    // ── Persistence ──

    function toInt(value, min, max, fallback) {
        if (typeof value !== 'number' || !isFinite(value)) return fallback;
        return Math.min(max, Math.max(min, Math.floor(value)));
    }

    /** Validate untrusted data. Anything unusable gives fresh progress. */
    function sanitize(raw) {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return fresh();
        if (raw.v !== VERSION) return fresh();
        if (!raw.cells || typeof raw.cells !== 'object' || Array.isArray(raw.cells)) return fresh();

        const state = fresh();
        for (const c of ALL_CELLS) {
            if (!Object.prototype.hasOwnProperty.call(raw.cells, c.key)) continue;
            const rc = raw.cells[c.key];
            if (!rc || typeof rc !== 'object') continue;
            const s = toInt(rc.s, 0, MAX_STREAK, null);
            const n = toInt(rc.n, 0, 1000000, null);
            if (s === null || n === null) continue;
            state.cells[c.key] = { s, n: Math.max(n, s > 0 ? 1 : 0) };
        }
        state.streak = toInt(raw.streak, 0, 9999, 0);
        state.bestStreak = Math.max(toInt(raw.bestStreak, 0, 9999, 0), state.streak);
        state.maxLevel = toInt(raw.maxLevel, 1, LEVELS.length, 1);
        const rc = raw.count && typeof raw.count === 'object' ? raw.count : {};
        const total = toInt(rc.total, 0, 1000000, 0);
        state.count = { correct: Math.min(toInt(rc.correct, 0, 1000000, 0), total), total };
        applyUnlocks(state);
        return state;
    }

    /** Load progress from a storage object (localStorage). Never throws. */
    function load(storage) {
        try {
            if (!storage) return fresh();
            const text = storage.getItem(STORAGE_KEY);
            if (text === null || text === undefined) return fresh();
            return sanitize(JSON.parse(text));
        } catch (e) {
            return fresh();
        }
    }

    /** Save progress. Returns false if storage is unavailable. */
    function save(storage, state) {
        try {
            if (!storage) return false;
            storage.setItem(STORAGE_KEY, JSON.stringify(state));
            return true;
        } catch (e) {
            return false;
        }
    }

    function clear(storage) {
        try {
            if (storage) storage.removeItem(STORAGE_KEY);
        } catch (e) {
            // ignore
        }
    }

    return {
        VERSION,
        STORAGE_KEY,
        MASTERY_STREAK,
        UNLOCK_PERCENT,
        COUNT_GOAL,
        DEALERS,
        ROWS,
        ALL_CELLS,
        CELL_BY_KEY,
        LEVELS,
        LEVEL_OF_CELL,
        RANKS,
        cellKey,
        rowLabel,
        cellLabel,
        rankFor,
        cellOf,
        fresh,
        sanitize,
        load,
        save,
        clear,
        isMastered,
        cellStatus,
        masteredCount,
        totalCells,
        overallPercent,
        levelProgress,
        levelStatus,
        applyUnlocks,
        recordDecision,
        recordCountCheck,
        cellWeight,
        drillPool,
        pickDrillCell,
    };
})();

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { Progress };
}
