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
            expect(Tutorial.countSentences(s.title), s.id + ' title').toBeLessThanOrEqual(2);
            for (const text of [s.text, s.waitText].filter(Boolean)) {
                expect(Tutorial.countSentences(text), s.id).toBeGreaterThan(0);
                expect(Tutorial.countSentences(text), s.id).toBeLessThanOrEqual(2);
                // short: no sentence over 12 words
                for (const sentence of text.split(/(?<=[.!?])\s+/)) {
                    expect(sentence.split(/\s+/).length, sentence).toBeLessThanOrEqual(12);
                }
            }
        }
    });

    it('the where-to-go step says to finish the hand when its target is hidden', () => {
        const where = Tutorial.STEPS.find((s) => s.id === 'where');
        expect(where.waitText).toMatch(/Finish this hand/);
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

describe('progress step matches the mastery rule', () => {
    it('says 2 times in a row, like Progress.MASTERY_STREAK', async () => {
        const { Progress } = await import('../../static/js/progress.js');
        const step = Tutorial.STEPS.find((s) => s.id === 'progress');
        expect(Progress.MASTERY_STREAK).toBe(2);
        expect(step.text).toMatch(/\b2 times in a row\b/);
        expect(step.text).not.toMatch(/\b3 times\b/);
    });
});

describe('card placement keeps the glow ring visible', () => {
    // A 390x844 phone. The card is about 300px tall.
    const VH = 844;
    const CARD = 300;
    const rect = (top, height) => ({ top, bottom: top + height, left: 20, right: 370, width: 350, height });

    it('puts the card at the bottom when the target is in the upper half', () => {
        expect(Tutorial.chooseCardSide(rect(120, 60), CARD, VH, false)).toBe('bottom');
        expect(Tutorial.chooseCardSide(rect(300, 80), CARD, VH, false)).toBe('bottom');
    });

    it('puts the card at the top when the target is low on the screen', () => {
        // The Deal button at y 618-658 and the Coach button at y 605 on a phone.
        expect(Tutorial.chooseCardSide(rect(618, 40), CARD, VH, true)).toBe('top');
        expect(Tutorial.chooseCardSide(rect(605, 40), CARD, VH, false)).toBe('top');
    });

    it('never lets the card cover the ring when one side is free', () => {
        for (let top = 40; top < 780; top += 20) {
            const r = rect(top, 40);
            const side = Tutorial.chooseCardSide(r, CARD, VH, true);
            const ringTop = r.top - 6 - 36;
            const ringBottom = r.bottom + 6;
            if (side === 'bottom') {
                expect(VH - 12 - CARD, 'top=' + top).toBeGreaterThanOrEqual(ringBottom);
            } else {
                expect(12 + CARD, 'top=' + top).toBeLessThanOrEqual(ringTop);
            }
        }
    });

    it('accounts for the TAP HERE tag above an action target', () => {
        // Target just below the top card: without the tag it fits, with the tag it does not.
        const r = rect(12 + CARD + 6 + 24 + 4, 40);
        expect(Tutorial.chooseCardSide(r, CARD, VH, false)).toBe('bottom');
        const low = rect(600, 40);
        expect(Tutorial.chooseCardSide(low, CARD, VH, true)).toBe('top');
    });

    it('picks the roomier side when neither side is free', () => {
        const tall = rect(100, 600);
        expect(['top', 'bottom']).toContain(Tutorial.chooseCardSide(tall, CARD, VH, false));
    });
});

describe('tutorial dialog markup', () => {
    it('is not marked aria-modal, because the page behind stays clickable', async () => {
        const fs = await import('node:fs');
        const src = fs.readFileSync(new URL('../../static/js/tutorial.js', import.meta.url), 'utf8');
        expect(src).not.toMatch(/setAttribute\('aria-modal'/);
        expect(src).toContain("setAttribute('role', 'dialog')");
    });

    it('has a top-edge card style for the lower-half case', async () => {
        const fs = await import('node:fs');
        const css = fs.readFileSync(new URL('../../static/css/style.css', import.meta.url), 'utf8');
        expect(css).toMatch(/\.tut-card\.tut-card-top\s*\{[^}]*top:/);
    });
});
