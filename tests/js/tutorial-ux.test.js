/**
 * Tutorial and chart behaviour on the real page (jsdom): click-through only,
 * everything else inert while it is open and restored after, the chart closes
 * easily and returns focus, the How it works link lives in a quiet corner and
 * can be hidden, and the tutorial auto-starts only once.
 * jsdom does not block clicks on inert elements, so these tests check the
 * inert attribute (what the browser acts on) and the code guards.
 */
import { describe, it, expect } from 'vitest';
import { bootPage, waitFor, settle } from './helpers/page.js';

const CARD = '.tut-card';

function tutorialCard(p) {
    return p.window.document.querySelector(CARD);
}

function isOpen(p) {
    const c = tutorialCard(p);
    return !!c && !c.hidden;
}

function press(p, key) {
    const e = new p.window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
    p.window.document.dispatchEvent(e);
    return e;
}

/** Everything a player could press or read behind the overlays. */
function pageParts(p) {
    return [...p.window.document.body.children].filter(
        (el) => !/^(SCRIPT|STYLE|LINK)$/.test(el.tagName) && !el.matches('.tut-dim, .tut-ring, .tut-card')
    );
}

describe('tutorial is click-through only', () => {
    async function openFresh() {
        const p = await bootPage([], 0, { deal: false, freshTutorial: true });
        await waitFor(() => isOpen(p), 'the tutorial to auto-start');
        return p;
    }

    it('the card has only Back, Next and Skip, and no inputs or links', async () => {
        const p = await openFresh();
        const card = tutorialCard(p);
        const buttons = [...card.querySelectorAll('button')].map((b) => b.id).sort();
        expect(buttons).toEqual(['tut-back', 'tut-main', 'tut-skip']);
        expect(card.querySelectorAll('input, select, textarea, a, [tabindex]').length).toBe(0);
        expect(p.$('tut-main').textContent).toBe('Next');
        expect(p.$('tut-skip').textContent).toBe('Skip');
    });

    it('Next walks every step and the last step ends it; no step says Tap or asks for an action', async () => {
        const p = await openFresh();
        const steps = p.window.eval('Tutorial.STEPS.length');
        expect(steps).toBeGreaterThanOrEqual(5);
        for (let i = 1; i <= steps; i++) {
            expect(p.$('tut-step').textContent).toBe('Step ' + i + ' of ' + steps);
            expect(tutorialCard(p).textContent).not.toMatch(/tap here|press|click/i);
            expect(p.$('tut-main').textContent).toBe(i === steps ? 'Done' : 'Next');
            p.click('tut-main');
        }
        expect(isOpen(p)).toBe(false);
    });

    it('Back goes one step back and is disabled on the first step', async () => {
        const p = await openFresh();
        expect(p.$('tut-back').disabled).toBe(true);
        p.click('tut-main');
        p.click('tut-main');
        expect(p.$('tut-step').textContent).toMatch(/^Step 3 /);
        p.click('tut-back');
        expect(p.$('tut-step').textContent).toMatch(/^Step 2 /);
    });

    it('Skip closes it and Escape closes it', async () => {
        const p = await openFresh();
        p.click('tut-skip');
        expect(isOpen(p)).toBe(false);
        p.window.eval('Tutorial.open(0)');
        expect(isOpen(p)).toBe(true);
        press(p, 'Escape');
        expect(isOpen(p)).toBe(false);
    });
});

describe('everything else is inert while the tutorial is open', () => {
    it('inerts every part of the page, then restores each one exactly', async () => {
        const p = await bootPage([], 0, { deal: false });
        const parts = pageParts(p);
        expect(parts.map((el) => el.id)).toEqual(expect.arrayContaining(['page-bar', 'table', 'page-footer', 'progress-chart']));
        // An element that already had aria-hidden keeps its own value afterwards.
        p.$('page-footer').setAttribute('aria-hidden', 'false');
        const before = parts.map((el) => [el.hasAttribute('inert'), el.getAttribute('aria-hidden')]);

        p.window.eval('Tutorial.open(0)');
        for (const el of parts) {
            expect(el.hasAttribute('inert'), el.id).toBe(true);
            expect(el.getAttribute('aria-hidden'), el.id).toBe('true');
        }
        // The game buttons, chart, Coach, count toggle, Drill and settings all sit inside those parts.
        for (const id of ['deal-btn', 'hit-btn', 'hint-btn', 'chart-toggle-btn', 'count-display', 'drill-toggle-btn', 'summary-btn', 'reset-bankroll-btn', 'how-btn', 'help-btn']) {
            expect(p.$(id).closest('[inert]'), id).not.toBeNull();
        }
        // The tutorial card itself is live.
        expect(tutorialCard(p).closest('[inert]')).toBeNull();

        p.click('tut-skip');
        expect(p.window.document.querySelectorAll('[inert]').length).toBe(0);
        expect(parts.map((el) => [el.hasAttribute('inert'), el.getAttribute('aria-hidden')])).toEqual(before);
        expect(p.$('page-footer').getAttribute('aria-hidden')).toBe('false');
    });

    it('the chart cannot be opened over the tutorial', async () => {
        const p = await bootPage([], 0, { deal: false });
        p.window.eval('Tutorial.open(0)');
        p.click('chart-toggle-btn'); // jsdom ignores inert for clicks, so this proves the guard too
        expect(p.$('progress-chart').hidden).toBe(true);
        expect(p.window.eval('ProgressUI._chartOpen')).toBe(false);
    });

    it('opening the tutorial closes an open chart first', async () => {
        const p = await bootPage([], 0, { deal: false });
        p.click('chart-toggle-btn');
        expect(p.$('progress-chart').hidden).toBe(false);
        p.window.eval('Tutorial.open(0)');
        expect(p.$('progress-chart').hidden).toBe(true);
        expect(p.$('chart-toggle-btn').getAttribute('aria-expanded')).toBe('false');
        expect(isOpen(p)).toBe(true);
        p.click('tut-skip');
        expect(p.window.document.querySelectorAll('[inert]').length).toBe(0);
        expect(p.$('progress-chart').hidden).toBe(true);
    });

    it('a game in progress is untouched by opening and closing the tutorial', async () => {
        const p = await bootPage(['10', '6', '7', '10', '5'], 1);
        const hands = p.$('player-cards').children.length;
        const actions = p.$('action-buttons').style.display;
        p.window.eval('Tutorial.open(0)');
        p.click('tut-skip');
        expect(p.$('player-cards').children.length).toBe(hands);
        expect(p.$('action-buttons').style.display).toBe(actions);
        expect(p.$('hit-btn').disabled).toBe(false);
        expect(p.window.document.querySelectorAll('[inert]').length).toBe(0);
    });
});

describe('strategy chart closes easily', () => {
    async function openChart() {
        const p = await bootPage([], 0, { deal: false });
        p.$('chart-toggle-btn').focus();
        p.click('chart-toggle-btn');
        return p;
    }

    it('opens as a modal dialog outside the table, with the page behind inert', async () => {
        const p = await openChart();
        const chart = p.$('progress-chart');
        expect(chart.hidden).toBe(false);
        expect(p.$('table').contains(chart)).toBe(false);
        expect(chart.querySelector('[role="dialog"]').getAttribute('aria-modal')).toBe('true');
        expect(p.$('table').hasAttribute('inert')).toBe(true);
        expect(chart.hasAttribute('inert')).toBe(false);
        expect(p.$('chart-toggle-btn').getAttribute('aria-expanded')).toBe('true');
        expect(p.window.document.activeElement.id).toBe('chart-close-btn');
        expect(p.$('heat-map').querySelectorAll('table.heat').length).toBe(3);
    });

    it('the X button closes it, restores the page and returns focus to the opener', async () => {
        const p = await openChart();
        p.click('chart-close-btn');
        expect(p.$('progress-chart').hidden).toBe(true);
        expect(p.window.document.querySelectorAll('[inert]').length).toBe(0);
        expect(p.window.document.activeElement.id).toBe('chart-toggle-btn');
        expect(p.$('chart-toggle-btn').getAttribute('aria-expanded')).toBe('false');
    });

    it('Escape closes it and returns focus', async () => {
        const p = await openChart();
        const e = press(p, 'Escape');
        expect(e.defaultPrevented).toBe(true);
        expect(p.$('progress-chart').hidden).toBe(true);
        expect(p.window.document.querySelectorAll('[inert]').length).toBe(0);
        expect(p.window.document.activeElement.id).toBe('chart-toggle-btn');
    });

    const ptr = (p, id, type) => p.$(id).dispatchEvent(new p.window.Event(type, { bubbles: true }));

    it('a tap on the backdrop closes it; a tap inside the sheet does not', async () => {
        const p = await openChart();
        for (const id of ['heat-map', 'chart-title']) {
            ptr(p, id, 'pointerdown');
            ptr(p, id, 'pointerup');
        }
        expect(p.$('progress-chart').hidden).toBe(false);
        ptr(p, 'progress-chart', 'pointerdown');
        ptr(p, 'progress-chart', 'pointerup');
        expect(p.$('progress-chart').hidden).toBe(true);
        expect(p.window.document.activeElement.id).toBe('chart-toggle-btn');
    });

    it('a drag that starts in the sheet and ends on the backdrop does not close it', async () => {
        const p = await openChart();
        ptr(p, 'heat-map', 'pointerdown');
        ptr(p, 'progress-chart', 'pointerup');
        expect(p.$('progress-chart').hidden).toBe(false);
        // The stray release is forgotten: a lone release on the backdrop still does nothing.
        ptr(p, 'progress-chart', 'pointerup');
        expect(p.$('progress-chart').hidden).toBe(false);
        // And a drag that starts on the backdrop and ends in the sheet does not close it.
        ptr(p, 'progress-chart', 'pointerdown');
        ptr(p, 'heat-map', 'pointerup');
        expect(p.$('progress-chart').hidden).toBe(false);
    });

    it('locks page scroll while open and restores it exactly', async () => {
        const p = await bootPage([], 0, { deal: false });
        const doc = p.window.document;
        doc.body.style.overflow = 'auto';
        p.click('chart-toggle-btn');
        expect(doc.body.style.overflow).toBe('hidden');
        expect(doc.documentElement.style.overflow).toBe('hidden');
        press(p, 'Escape');
        expect(doc.body.style.overflow).toBe('auto');
        expect(doc.documentElement.style.overflow).toBe('');
    });

    it('focus goes to the Chart button when the opener was removed', async () => {
        const p = await bootPage([], 0, { deal: false });
        const doc = p.window.document;
        const opener = doc.createElement('button');
        doc.getElementById('table').appendChild(opener);
        opener.focus();
        p.click('chart-toggle-btn'); // click() does not move focus, so the opener is the extra button
        expect(p.$('progress-chart').hidden).toBe(false);
        opener.remove();
        press(p, 'Escape');
        expect(p.$('progress-chart').hidden).toBe(true);
        expect(doc.activeElement.id).toBe('chart-toggle-btn');
    });

    it('Escape does nothing once it is closed, and it can be reopened', async () => {
        const p = await openChart();
        press(p, 'Escape');
        const e = press(p, 'Escape');
        expect(e.defaultPrevented).toBe(false);
        p.click('chart-toggle-btn');
        expect(p.$('progress-chart').hidden).toBe(false);
        expect(p.window.document.querySelectorAll('[inert]').length).toBeGreaterThan(0);
    });

    it('Tab stays inside the chart', async () => {
        const p = await openChart();
        const doc = p.window.document;
        const buttons = [...p.$('progress-chart').querySelectorAll('button')].filter((b) => !b.closest('[hidden]'));
        expect(buttons[0].id).toBe('chart-close-btn');
        buttons[buttons.length - 1].focus();
        const e = new p.window.KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
        doc.dispatchEvent(e);
        expect(e.defaultPrevented).toBe(true);
        expect(doc.activeElement.id).toBe('chart-close-btn');
        const back = new p.window.KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true });
        doc.dispatchEvent(back);
        expect(doc.activeElement).toBe(buttons[buttons.length - 1]);
    });

    it('closing with the reset confirm showing leaves the reset row tidy', async () => {
        const p = await openChart();
        p.click('reset-progress-btn');
        expect(p.$('reset-progress-confirm').hidden).toBe(false);
        press(p, 'Escape');
        expect(p.$('reset-progress-confirm').hidden).toBe(true);
        expect(p.$('reset-progress-btn').hidden).toBe(false);
    });

    it('the X is at least 44px', async () => {
        const fs = await import('node:fs');
        const css = fs.readFileSync(new URL('../../static/css/style.css', import.meta.url), 'utf8');
        const rule = css.match(/\.chart-close\s*\{([^}]*)\}/)[1];
        expect(parseInt(rule.match(/width:\s*(\d+)px/)[1], 10)).toBeGreaterThanOrEqual(44);
        expect(parseInt(rule.match(/height:\s*(\d+)px/)[1], 10)).toBeGreaterThanOrEqual(44);
    });
});

describe('How it works link', () => {
    it('sits in the header corner, outside the game area, and Help sits in the footer', async () => {
        const p = await bootPage([], 0, { deal: false });
        expect(p.$('table').contains(p.$('how-btn'))).toBe(false);
        expect(p.$('how-btn').closest('#page-bar')).not.toBeNull();
        expect(p.$('help-btn').closest('footer')).not.toBeNull();
        expect(p.$('table').contains(p.$('help-btn'))).toBe(false);
        expect(p.$('how-wrap').hidden).toBe(false);
        // It comes before the table in the page, a quiet strip above it.
        expect(p.$('page-bar').compareDocumentPosition(p.$('table')) & 4).toBeTruthy();
    });

    it('opens the tutorial, and so does Help', async () => {
        const p = await bootPage([], 0, { deal: false });
        p.click('how-btn');
        expect(isOpen(p)).toBe(true);
        p.click('tut-skip');
        p.click('help-btn');
        expect(isOpen(p)).toBe(true);
    });

    it('Hide this link hides it, remembers it, and moves focus to Help', async () => {
        const p = await bootPage([], 0, { deal: false });
        p.$('how-hide-btn').focus();
        p.click('how-hide-btn');
        expect(p.$('how-wrap').hidden).toBe(true);
        expect(p.window.localStorage.getItem('bj-learn-howlink-v1')).toBe('hidden');
        expect(p.window.document.activeElement.id).toBe('help-btn');
        // The tutorial is still reachable from Help.
        p.click('help-btn');
        expect(isOpen(p)).toBe(true);
    });

    it('"Show How it works link" in the footer undoes the hide and is gone while the link shows', async () => {
        const p = await bootPage([], 0, { deal: false });
        expect(p.$('how-show-btn').hidden).toBe(true);
        expect(p.$('how-show-btn').closest('footer')).not.toBeNull();
        p.click('how-hide-btn');
        expect(p.$('how-show-btn').hidden).toBe(false);
        p.$('how-show-btn').focus();
        p.click('how-show-btn');
        expect(p.$('how-wrap').hidden).toBe(false);
        expect(p.$('how-show-btn').hidden).toBe(true);
        expect(p.window.localStorage.getItem('bj-learn-howlink-v1')).toBeNull();
        expect(p.window.document.activeElement.id).toBe('how-btn');
    });

    it('stays hidden on the next visit', async () => {
        const p = await bootPage([], 0, { deal: false, storage: { 'bj-learn-howlink-v1': 'hidden' } });
        expect(p.$('how-wrap').hidden).toBe(true);
        expect(p.$('help-btn').hidden).toBe(false);
    });

    it('closing the tutorial returns focus to what opened it', async () => {
        const p = await bootPage([], 0, { deal: false });
        p.$('help-btn').focus();
        p.click('help-btn');
        p.click('tut-skip');
        expect(p.window.document.activeElement.id).toBe('help-btn');
    });
});

describe('first visit', () => {
    it('auto-starts once and is remembered at once, so a reload does not repeat it', async () => {
        const p = await bootPage([], 0, { deal: false, freshTutorial: true });
        await waitFor(() => isOpen(p), 'the tutorial to auto-start');
        // Remembered while it is still open.
        expect(p.window.localStorage.getItem('bj-learn-tutorial-v1')).toBe('done');
        p.click('tut-skip');
        expect(p.window.eval('Tutorial.shouldAutoStart(window.localStorage)')).toBe(false);
    });

    it('does not start when it was already seen', async () => {
        const p = await bootPage([], 0, { deal: false });
        await settle();
        expect(tutorialCard(p)).toBeNull();
    });
});
