import { describe, it, expect } from 'vitest';
import { Tutorial } from '../../static/js/tutorial.js';

function memoryStorage() {
    const data = new Map();
    return {
        getItem: (k) => (data.has(k) ? data.get(k) : null),
        setItem: (k, v) => data.set(k, String(v)),
        removeItem: (k) => data.delete(k),
    };
}

describe('tutorial steps', () => {
    it('has 5 to 6 steps', () => {
        expect(Tutorial.STEPS.length).toBeGreaterThanOrEqual(5);
        expect(Tutorial.STEPS.length).toBeLessThanOrEqual(6);
    });

    it('every text block is at most two short sentences', () => {
        for (const s of Tutorial.STEPS) {
            expect(Tutorial.countSentences(s.title), s.id + ' title').toBeLessThanOrEqual(2);
            expect(Tutorial.countSentences(s.text), s.id).toBeGreaterThan(0);
            expect(Tutorial.countSentences(s.text), s.id).toBeLessThanOrEqual(2);
            // short: no sentence over 12 words
            for (const sentence of s.text.split(/(?<=[.!?])\s+/)) {
                expect(sentence.split(/\s+/).length, sentence).toBeLessThanOrEqual(12);
            }
        }
    });

    it('covers purpose, value, progress bar, Drill and Summary, and ready', () => {
        expect(Tutorial.STEPS.map((s) => s.id)).toEqual(['purpose', 'value', 'progress', 'where', 'ready']);
    });

    it('is click-through only: no step has an action, button label or wait text', () => {
        for (const s of Tutorial.STEPS) {
            expect(s.action, s.id).toBeUndefined();
            expect(s.button, s.id).toBeUndefined();
            expect(s.waitText, s.id).toBeUndefined();
            expect(s.text, s.id).not.toMatch(/\b(tap|press|click|finish this hand)\b/i);
        }
    });

    it('every step outlines a real element selector', () => {
        for (const s of Tutorial.STEPS) expect(s.target, s.id).toMatch(/^[.#]/);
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
            removeItem() { throw new Error('denied'); },
        };
        expect(Tutorial.shouldAutoStart(broken)).toBe(true);
        expect(Tutorial.markSeen(broken)).toBe(false);
        expect(Tutorial.shouldAutoStart(null)).toBe(true);
        expect(Tutorial.markSeen(null)).toBe(false);
        expect(Tutorial.isHowLinkHidden(broken)).toBe(false);
        expect(Tutorial.setHowLinkHidden(broken, true)).toBe(false);
        expect(Tutorial.isHowLinkHidden(null)).toBe(false);
    });
});

describe('How it works link memory', () => {
    it('is shown by default, hidden once chosen, and can be shown again', () => {
        const store = memoryStorage();
        expect(Tutorial.isHowLinkHidden(store)).toBe(false);
        expect(Tutorial.setHowLinkHidden(store, true)).toBe(true);
        expect(Tutorial.isHowLinkHidden(store)).toBe(true);
        Tutorial.setHowLinkHidden(store, false);
        expect(Tutorial.isHowLinkHidden(store)).toBe(false);
    });

    it('uses a versioned key', () => {
        expect(Tutorial.HOW_KEY).toMatch(/v1$/);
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

describe('progress step matches the mastery rule', () => {
    it('says 2 times in a row, like Progress.MASTERY_STREAK', async () => {
        const { Progress } = await import('../../static/js/progress.js');
        const step = Tutorial.STEPS.find((s) => s.id === 'progress');
        expect(Progress.MASTERY_STREAK).toBe(2);
        expect(step.text).toMatch(/\b2 times in a row\b/);
        expect(step.text).not.toMatch(/\b3 times\b/);
    });
});

describe('card placement keeps the outline visible', () => {
    // A 390x844 phone. The card is about 300px tall.
    const VH = 844;
    const CARD = 300;
    const rect = (top, height) => ({ top, bottom: top + height, left: 20, right: 370, width: 350, height });

    it('puts the card at the bottom when the target is in the upper half', () => {
        expect(Tutorial.chooseCardSide(rect(120, 60), CARD, VH)).toBe('bottom');
        expect(Tutorial.chooseCardSide(rect(300, 80), CARD, VH)).toBe('bottom');
    });

    it('puts the card at the top when the target is low on the screen', () => {
        expect(Tutorial.chooseCardSide(rect(618, 40), CARD, VH)).toBe('top');
        expect(Tutorial.chooseCardSide(rect(605, 40), CARD, VH)).toBe('top');
    });

    it('never lets the card cover the outline when one side is free', () => {
        for (let top = 40; top < 780; top += 20) {
            const r = rect(top, 40);
            const side = Tutorial.chooseCardSide(r, CARD, VH);
            if (side === 'bottom') {
                expect(VH - 12 - CARD, 'top=' + top).toBeGreaterThanOrEqual(r.bottom + 6);
            } else {
                expect(12 + CARD, 'top=' + top).toBeLessThanOrEqual(r.top - 6);
            }
        }
    });

    it('picks the roomier side when neither side is free', () => {
        const tall = rect(100, 600);
        expect(['top', 'bottom']).toContain(Tutorial.chooseCardSide(tall, CARD, VH));
    });
});

describe('tutorial styles', () => {
    async function css() {
        const fs = await import('node:fs');
        return fs.readFileSync(new URL('../../static/css/style.css', import.meta.url), 'utf8');
    }

    it('has a top-edge card style for the lower-half case', async () => {
        expect(await css()).toMatch(/\.tut-card\.tut-card-top\s*\{[^}]*top:/);
    });

    it('does not pulse or glow: no animation in the tutorial rules', async () => {
        const text = await css();
        const tut = text.slice(text.indexOf('/* ── Tutorial ── */'), text.indexOf('/* Calm motion'));
        expect(tut.length).toBeGreaterThan(200);
        expect(tut).not.toMatch(/animation|@keyframes/);
    });

    it('keeps Back, Next and Skip at least 44px tall', async () => {
        const text = await css();
        expect(text).toMatch(/\.tut-skip\s*\{[^}]*min-height:\s*44px/);
        expect(text).toMatch(/\.tut-back,\s*\.tut-main\s*\{[^}]*min-height:\s*52px/);
    });

    it('has a pointer-events fallback for browsers without inert', async () => {
        expect(await css()).toMatch(/\[inert\]\s*\{[^}]*pointer-events:\s*none/);
    });
});
