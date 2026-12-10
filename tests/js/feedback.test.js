/**
 * Behavioural tests for feedback retention. They drive the real page in jsdom
 * (see helpers/page.js): rig the shoe, click the real buttons, read the DOM.
 *
 * The rule: the verdict, because line, spot note and Why card of the decision
 * the player just made stay on screen after the game moves on (a split, a
 * stand with more hands, a double or a bust on a split hand). Old feedback is
 * replaced by the next decision, not wiped by the one that just ran.
 */
import { describe, it, expect } from 'vitest';
import { bootPage, settle, tick } from './helpers/page.js';

describe('feedback stays visible after the game moves on', () => {
    it('Split on 9,9 vs 7 keeps the verdict, because line, spot note and Why card', async () => {
        const p = await bootPage(['9', '7', '9', '10', '2', '3']);
        expect(p.verdict()).toBe('');
        p.click('split-btn');
        expect(p.verdict()).toBe('Optimal: Stand');
        expect(p.because()).toContain('18 beats');
        expect(p.note()).not.toBe('');
        expect(p.why()).toContain('beats the dealer');
    });

    it('Stand on the first split hand keeps its verdict while the second hand is up', async () => {
        const p = await bootPage(['8', '6', '8', '10', '3', '3']);
        p.click('split-btn'); // 8,8 vs 6: Split is right
        expect(p.verdict()).toBe('Split \u2014 correct');
        p.click('stand-btn'); // first hand is 8,3 = 11: Stand is a mistake
        await tick();
        expect(p.verdict()).toBe('Optimal: Double');
        expect(p.because()).not.toBe('');
        expect(p.note()).not.toBe('');
    });

    it('Double on a split hand keeps its verdict while the next hand is up', async () => {
        const p = await bootPage(['8', '6', '8', '10', '3', '3', '5']);
        p.click('split-btn');
        p.click('double-btn'); // 8,3 = 11 vs 6: Double is right
        await tick();
        expect(p.verdict()).toBe('Double \u2014 correct');
        expect(p.because()).not.toBe('');
        expect(p.note()).not.toBe('');
    });

    it('a Hit that busts a split hand keeps its verdict while the next hand is up', async () => {
        const p = await bootPage(['9', '6', '9', '10', '7', '3', 'K']);
        p.click('split-btn');
        p.click('hit-btn'); // 9,7 = 16 vs 6: Hit is a mistake, and it busts
        expect(p.verdict()).toBe('Optimal: Stand');
        expect(p.because()).not.toBe('');
        expect(p.note()).toContain('Streak reset');
    });

    it('a Hit that does not bust a split hand keeps counting moves (Move 2, by design)', async () => {
        // Split hands can take several decisions, so the "Move N:" prefix keeps
        // counting until play moves to another hand or the hand ends.
        const p = await bootPage(['9', '6', '9', '10', '2', '3', '3', '5']);
        p.click('split-btn');
        p.click('hit-btn'); // 9,2 = 11 vs 6: Hit is a mistake, hand 1 becomes 14
        expect(p.verdict()).toBe('Optimal: Double');
        p.click('hit-btn'); // 14 vs 6: second decision on the same hand
        expect(p.verdict()).toContain('Move 2: ');
    });

    it('the next decision replaces the old feedback', async () => {
        const p = await bootPage(['9', '6', '9', '10', '7', '3', 'K']);
        p.click('split-btn');
        p.click('hit-btn'); // busts: the second hand (9,3 = 12 vs 6) is up
        expect(p.verdict()).toBe('Optimal: Stand');
        p.click('stand-btn'); // 12 vs 6: Stand is right
        await settle();
        expect(p.verdict()).toBe('Stand \u2014 correct');
    });
});

describe('a forced click on a blocked play does nothing', () => {
    it('Double with too few chips is not judged, not scored and does not touch the game', async () => {
        // 600 bet on a 1000 bankroll: 5,6 vs 6 would double, but 1200 is not there.
        const p = await bootPage(['5', '6', '6', '10', '4'], 6);
        expect(p.$('double-btn').disabled).toBe(true);
        p.$('double-btn').disabled = false; // force it
        p.click('double-btn');
        await settle();
        expect(p.verdict()).toBe('');
        expect(p.window.localStorage.getItem('bj-learn-progress-v2')).toBeNull();
        // The decision is still open: Hit is judged normally afterwards.
        p.click('hit-btn');
        expect(p.verdict()).not.toBe('');
    });
});

