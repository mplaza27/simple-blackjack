/**
 * Learning progress — pure logic, no DOM.
 *
 * Basic strategy is split into "cells": one per (hand type x row x group of
 * dealer upcards). Neighbouring dealer upcards share a cell when the chart
 * play AND the close-call entry are identical (see groupColumns).
 *
 * A cell is EARNED (mastered) after MASTERY_STREAK correct decisions in a row
 * with no hint. Earned stays earned. A later wrong decision marks the cell
 * "needs review": it shows on the heat map and is drilled more, but it does
 * not lower the overall % and does not clear the earned flag. Getting it right
 * MASTERY_STREAK times in a row again clears the review flag.
 * A wrong decision or a revealed hint resets the cell's streak.
 * "Also fine" decisions (close calls) change nothing.
 *
 * State is plain JSON so it can be persisted in localStorage.
 */

if (typeof require !== 'undefined') {
    if (typeof Strategy === 'undefined') {
        globalThis.Strategy = require('./strategy.js').Strategy;
    }
    if (typeof CloseCalls === 'undefined') {
        globalThis.CloseCalls = require('./closecalls.js').CloseCalls;
    }
}

const Progress = (() => {
    const VERSION = 2;
    const STORAGE_KEY = 'bj-learn-progress-v2';
    const MASTERY_STREAK = 2;
    const UNLOCK_PERCENT = 90;
    const COUNT_GOAL = 5; // correct count checks needed to finish the count level
    const MAX_STREAK = 99;

    const DEALERS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'A'];
    const HARD_ROWS = [8, 9, 10, 11, 12, 13, 14, 15, 16, 17]; // 8 means "8 or less"
    const SOFT_ROWS = [2, 3, 4, 5, 6, 7, 8, 9]; // Ace plus this card
    const PAIR_ROWS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'A'];

    const ROWS = { hard: HARD_ROWS, soft: SOFT_ROWS, pair: PAIR_ROWS };

    // Dealer upcards that may share a cell when the play is identical.
    const DEALER_BLOCKS = [['2', '3'], ['4', '5', '6']];
    // Rows where every dealer upcard may share a cell (when identical):
    // hard 17 and the pair of tens.
    const WHOLE_ROWS = { hard: [17], pair: ['10'] };

    function cellKey(kind, row, colsLabel) {
        return kind + ':' + row + ':' + colsLabel;
    }

    /** '2','3','4','7','8' -> '2-4,7-8'. Runs follow the dealer order. */
    function colsLabel(cols) {
        const idx = cols.map((c) => DEALERS.indexOf(c)).sort((a, b) => a - b);
        const runs = [];
        for (const i of idx) {
            const last = runs[runs.length - 1];
            if (last && last[1] === i - 1) last[1] = i;
            else runs.push([i, i]);
        }
        return runs.map((r) => (r[0] === r[1] ? DEALERS[r[0]] : DEALERS[r[0]] + '-' + DEALERS[r[1]])).join(',');
    }

    function chartRow(kind, row) {
        if (kind === 'hard') return Strategy.HARD[row];
        if (kind === 'soft') return Strategy.SOFT[row];
        return Strategy.PAIRS[row];
    }

    /** Two dealer upcards play identically: same chart action and same close-call entry. */
    function sameSpot(kind, row, a, b) {
        const r = chartRow(kind, row);
        if (r[a] !== r[b]) return false;
        const ca = CloseCalls.get(kind + ':' + row + ':' + a);
        const cb = CloseCalls.get(kind + ':' + row + ':' + b);
        if (!ca && !cb) return true;
        if (!ca || !cb) return false;
        return JSON.stringify(ca) === JSON.stringify(cb);
    }

    /** Split a list of dealer upcards into classes that play identically. */
    function classes(kind, row, cols) {
        const out = [];
        for (const c of cols) {
            const hit = out.find((g) => sameSpot(kind, row, g[0], c));
            if (hit) hit.push(c);
            else out.push([c]);
        }
        return out;
    }

    /** The dealer-upcard groups for one row. Each group becomes one cell. */
    function groupColumns(kind, row) {
        if ((WHOLE_ROWS[kind] || []).indexOf(row) >= 0) return classes(kind, row, DEALERS);
        const groups = [];
        const used = {};
        for (const block of DEALER_BLOCKS) {
            for (const g of classes(kind, row, block)) groups.push(g);
            for (const c of block) used[c] = true;
        }
        for (const c of DEALERS) if (!used[c]) groups.push([c]);
        // Keep the dealer order of the first member.
        groups.sort((x, y) => DEALERS.indexOf(x[0]) - DEALERS.indexOf(y[0]));
        return groups;
    }

    const ALL_CELLS = [];
    const CELL_BY_KEY = {};
    const CELL_AT = {}; // kind:row:dealer -> cell
    for (const kind of ['hard', 'soft', 'pair']) {
        for (const row of ROWS[kind]) {
            for (const cols of groupColumns(kind, row)) {
                const cell = { kind, row, cols, key: cellKey(kind, row, colsLabel(cols)) };
                ALL_CELLS.push(cell);
                CELL_BY_KEY[cell.key] = cell;
                for (const c of cols) CELL_AT[kind + ':' + row + ':' + c] = cell;
            }
        }
    }

    /** The cell that holds a given row and dealer upcard key. */
    function cellAt(kind, row, dealer) {
        return CELL_AT[kind + ':' + row + ':' + dealer] || null;
    }

    function rowLabel(kind, row) {
        if (kind === 'hard') return row === 8 ? '8-' : String(row);
        if (kind === 'soft') return 'A' + row;
        return row === '10' ? 'TT' : row + row;
    }

    function dealerText(cols) {
        return colsLabel(cols).replace(/A/g, 'Ace').replace(/,/g, ', ');
    }

    function cellLabel(cell) {
        const dealer = dealerText(cell.cols);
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
    function cellOf(hand, dealerUpcard, opts) {
        const col = Strategy.dealerKey(dealerUpcard);
        if (!col || DEALERS.indexOf(col) < 0) return null;
        let type = Strategy.handType(hand);
        // opts.noSplit: the pair cannot be split, so use its hard or soft total.
        // A,A is a soft 12, which is not a chart row, so it has no cell.
        if (type === 'pair' && opts && opts.noSplit === true) {
            type = hand.isSoft() ? 'soft' : 'hard';
        }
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
        return cellAt(kind, row, col);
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

    /** True once the cell was earned. Stays true after later mistakes. */
    function isMastered(state, key) {
        const c = state.cells[key];
        return !!c && c.e === 1;
    }

    /** True when an earned cell was missed since and has not been re-earned. */
    function needsReview(state, key) {
        const c = state.cells[key];
        return !!c && c.e === 1 && c.r === 1;
    }

    /** 'mastered' | 'review' | 'learning' | 'untouched' */
    function cellStatus(state, key) {
        const c = state.cells[key];
        if (!c || c.n === 0) return 'untouched';
        if (c.e === 1) return c.r === 1 ? 'review' : 'mastered';
        return 'learning';
    }

    function reviewCount(state) {
        let n = 0;
        for (const c of ALL_CELLS) if (needsReview(state, c.key)) n++;
        return n;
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
     *
     * info.earned:        the cell is earned after this decision.
     * info.newlyMastered: the cell was earned just now (first time).
     * info.needsReview:   an earned cell was missed and is flagged for review.
     * info.reEarned:      a review flag was cleared just now.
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
            earned: false,
            newlyMastered: false,
            needsReview: false,
            reEarned: false,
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

        const cell = next.cells[key] || { s: 0, n: 0, e: 0, r: 0 };
        info.streakBefore = cell.s;
        cell.n += 1;

        if (outcome === 'wrong') {
            cell.s = 0;
            next.streak = 0;
            // An earned cell stays earned; it is only flagged for review.
            if (cell.e === 1) {
                cell.r = 1;
                info.needsReview = true;
            }
        } else if (hint) {
            // A revealed hint always resets the cell streak. It never extends
            // the overall streak, and it does not break it if the move was fine.
            // It is not a mistake, so it does not flag an earned cell.
            cell.s = 0;
        } else if (outcome === 'best') {
            cell.s = Math.min(cell.s + 1, MAX_STREAK);
            next.streak = Math.min(next.streak + 1, 9999);
            if (next.streak > next.bestStreak) next.bestStreak = next.streak;
            if (cell.s >= MASTERY_STREAK) {
                if (cell.e !== 1) {
                    cell.e = 1;
                    info.newlyMastered = true;
                } else if (cell.r === 1) {
                    info.reEarned = true;
                }
                cell.r = 0;
            }
        }
        // outcome === 'also' without hint: nothing changes.

        next.cells[key] = cell;
        info.streakAfter = cell.s;
        info.earned = cell.e === 1;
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
        if (c.e === 1) return c.r === 1 ? 10 : 1; // needs review first, else keep warm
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
            // e and r are flags. A streak at the threshold is an earned cell.
            const e = rc.e === 1 || s >= MASTERY_STREAK ? 1 : 0;
            const r = e === 1 && rc.r === 1 && s < MASTERY_STREAK ? 1 : 0;
            state.cells[c.key] = { s, n: Math.max(n, s, e), e, r };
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
        colsLabel,
        cellAt,
        rowLabel,
        dealerText,
        cellLabel,
        rankFor,
        cellOf,
        fresh,
        sanitize,
        load,
        save,
        clear,
        isMastered,
        needsReview,
        cellStatus,
        masteredCount,
        reviewCount,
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
