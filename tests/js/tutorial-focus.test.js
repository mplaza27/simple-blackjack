/**
 * The tutorial's Tab handling, driven with real keydown events in jsdom.
 * The card is the last node in <body> and the spotlighted target sits earlier,
 * so the browser's own order would skip the target. Forward Tab must reach it.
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
    async function openAtCoachStep() {
        const p = await bootPage([], 0, { deal: false });
        const { window } = p;
        // jsdom has no layout: give every element a size so the target counts as visible.
        window.Element.prototype.getBoundingClientRect = () => ({ top: 100, bottom: 130, left: 10, right: 110, width: 100, height: 30 });
        window.Element.prototype.scrollIntoView = () => {};
        p.$('hint-btn').style.display = ''; // Coach is only shown mid-hand
        window.eval('Tutorial.open(2)'); // step 3: the Coach button is the target
        return p;
    }
    const tab = (p, shiftKey = false) => {
        const e = new p.window.KeyboardEvent('keydown', { key: 'Tab', shiftKey, bubbles: true, cancelable: true });
        p.window.document.dispatchEvent(e);
        return e;
    };

    it('forward Tab walks main, back, skip, then the Coach button, then wraps to main', async () => {
        const p = await openAtCoachStep();
        const doc = p.window.document;
        const seen = [doc.activeElement.id];
        for (let i = 0; i < 4; i++) {
            const e = tab(p);
            expect(e.defaultPrevented).toBe(true); // focus never leaves for the page or the browser
            seen.push(doc.activeElement.id);
        }
        expect(seen).toEqual(['tut-main', 'tut-back', 'tut-skip', 'hint-btn', 'tut-main']);
    });

    it('Shift+Tab from the first button reaches the Coach button, and back again', async () => {
        const p = await openAtCoachStep();
        const doc = p.window.document;
        tab(p, true);
        expect(doc.activeElement.id).toBe('hint-btn');
        tab(p, true);
        expect(doc.activeElement.id).toBe('tut-skip');
    });

    it('Escape still skips and closes the tutorial', async () => {
        const p = await openAtCoachStep();
        const e = new p.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
        p.window.document.dispatchEvent(e);
        expect(p.$('tut-main').closest('.tut-card').hidden).toBe(true);
        expect(p.window.localStorage.getItem('bj-learn-tutorial-v1')).toBe('done');
    });
});
