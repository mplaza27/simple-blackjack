/**
 * The tutorial's Tab handling, driven with real keydown events in jsdom.
 * The rest of the page is inert while the tutorial is open, so Tab only
 * cycles through the card's own buttons.
 */
import { describe, it, expect } from 'vitest';
import { bootPage } from './helpers/page.js';
import { Tutorial } from '../../static/js/tutorial.js';

describe('nextTabStop (pure)', () => {
    const [a, b, c] = ['a', 'b', 'c'];
    it('moves forward and wraps', () => {
        expect(Tutorial.nextTabStop([a, b, c], a, false)).toBe(b);
        expect(Tutorial.nextTabStop([a, b, c], c, false)).toBe(a);
    });
    it('moves backwards and wraps', () => {
        expect(Tutorial.nextTabStop([a, b, c], b, true)).toBe(a);
        expect(Tutorial.nextTabStop([a, b, c], a, true)).toBe(c);
    });
    it('focus outside the items goes to the first (or last) item', () => {
        expect(Tutorial.nextTabStop([a, b], 'elsewhere', false)).toBe(a);
        expect(Tutorial.nextTabStop([a, b], 'elsewhere', true)).toBe(b);
    });
    it('no items, no stop', () => {
        expect(Tutorial.nextTabStop([], a, false)).toBeNull();
    });
});

describe('Tab in the open tutorial (real page)', () => {
    async function openAtStep(n) {
        const p = await bootPage([], 0, { deal: false });
        // jsdom has no layout: give every element a size so the target counts as visible.
        p.window.Element.prototype.getBoundingClientRect = () => ({ top: 100, bottom: 130, left: 10, right: 110, width: 100, height: 30 });
        p.window.Element.prototype.scrollIntoView = () => {};
        p.window.eval('Tutorial.open(' + n + ')');
        return p;
    }
    const tab = (p, shiftKey = false) => {
        const e = new p.window.KeyboardEvent('keydown', { key: 'Tab', shiftKey, bubbles: true, cancelable: true });
        p.window.document.dispatchEvent(e);
        return e;
    };

    it('forward Tab cycles Skip, Back, Next inside the card and never leaves it', async () => {
        const p = await openAtStep(2);
        const doc = p.window.document;
        const seen = [doc.activeElement.id];
        for (let i = 0; i < 4; i++) {
            const e = tab(p);
            expect(e.defaultPrevented).toBe(true);
            seen.push(doc.activeElement.id);
        }
        // DOM order in the card: Skip, Back, Next
        expect(seen).toEqual(['tut-main', 'tut-skip', 'tut-back', 'tut-main', 'tut-skip']);
    });

    it('Shift+Tab from Next goes to Back', async () => {
        const p = await openAtStep(2);
        tab(p, true);
        expect(p.window.document.activeElement.id).toBe('tut-back');
    });

    it('on the first step Back is disabled and Tab skips it', async () => {
        const p = await openAtStep(0);
        const doc = p.window.document;
        expect(p.$('tut-back').disabled).toBe(true);
        tab(p);
        expect(doc.activeElement.id).toBe('tut-skip');
        tab(p);
        expect(doc.activeElement.id).toBe('tut-main');
    });

    it('Escape still skips and closes the tutorial', async () => {
        const p = await openAtStep(2);
        const e = new p.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
        p.window.document.dispatchEvent(e);
        expect(p.$('tut-main').closest('.tut-card').hidden).toBe(true);
        expect(p.window.localStorage.getItem('bj-learn-tutorial-v1')).toBe('done');
    });
});
