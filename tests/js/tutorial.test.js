import { describe, it, expect } from 'vitest';
import { Tutorial } from '../../static/js/tutorial.js';

function memoryStorage() {
    const data = new Map();
    return {
        getItem: (k) => (data.has(k) ? data.get(k) : null),
        setItem: (k, v) => data.set(k, String(v)),
    };
}

describe('tutorial steps', () => {
    it('has 4 to 6 steps', () => {
        expect(Tutorial.STEPS.length).toBeGreaterThanOrEqual(4);
        expect(Tutorial.STEPS.length).toBeLessThanOrEqual(6);
    });

    it('every text block is at most two short sentences', () => {
        for (const s of Tutorial.STEPS) {
            expect(Tutorial.countSentences(s.text), s.id).toBeGreaterThan(0);
            expect(Tutorial.countSentences(s.text), s.id).toBeLessThanOrEqual(2);
            expect(Tutorial.countSentences(s.title), s.id + ' title').toBeLessThanOrEqual(2);
            // short: no sentence over 12 words
            for (const sentence of s.text.split(/(?<=[.!?])\s+/)) {
                expect(sentence.split(/\s+/).length, sentence).toBeLessThanOrEqual(12);
            }
        }
    });

    it('covers purpose, getting value, progress bar and where to go', () => {
        const ids = Tutorial.STEPS.map((s) => s.id);
        expect(ids).toEqual(['purpose', 'play', 'check', 'progress', 'where']);
    });

    it('every step spotlights a real element selector', () => {
        for (const s of Tutorial.STEPS) expect(s.target, s.id).toMatch(/^[.#]/);
    });

    it('the action step uses a Tap here button', () => {
        const play = Tutorial.STEPS.find((s) => s.id === 'play');
        expect(play.action).toBe(true);
        expect(play.button).toBe('Tap here');
    });
});

describe('first-visit memory', () => {
    it('auto-starts on a first visit and not after it was seen', () => {
        const store = memoryStorage();
        expect(Tutorial.shouldAutoStart(store)).toBe(true);
        expect(Tutorial.markSeen(store)).toBe(true);
        expect(Tutorial.shouldAutoStart(store)).toBe(false);
    });

    it('uses a versioned key', () => {
        expect(Tutorial.STORAGE_KEY).toMatch(/v1$/);
    });

    it('survives broken or missing storage', () => {
        const broken = {
            getItem() { throw new Error('denied'); },
            setItem() { throw new Error('denied'); },
        };
        expect(Tutorial.shouldAutoStart(broken)).toBe(true);
        expect(Tutorial.markSeen(broken)).toBe(false);
        expect(Tutorial.shouldAutoStart(null)).toBe(true);
        expect(Tutorial.markSeen(null)).toBe(false);
    });
});

describe('navigation', () => {
    it('clamps step indexes', () => {
        const n = Tutorial.STEPS.length;
        expect(Tutorial.clampIndex(-3)).toBe(0);
        expect(Tutorial.clampIndex(2)).toBe(2);
        expect(Tutorial.clampIndex(99)).toBe(n - 1);
    });
});
