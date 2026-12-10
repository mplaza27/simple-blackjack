/**
 * Load the real page (index.html and every script in its order) into jsdom
 * and drive it. Shared by the behavioural tests. Nothing here reads a script
 * as text to make an assertion.
 */
import fs from 'node:fs';
import path from 'node:path';
import { afterEach } from 'vitest';
import { JSDOM } from 'jsdom';

const root = path.resolve(__dirname, '../../../static');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const scripts = [...html.matchAll(/<script src="(js\/[\w-]+\.js)"/g)].map((m) => m[1]);

const open = [];
afterEach(async () => {
    await settle(); // no animation timer may fire after its window is gone
    while (open.length) open.pop().window.close();
});

export const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

/** Let every queued zero-delay timer, and the ones they queue, run. */
export async function settle() {
    for (let i = 0; i < 10; i++) await tick();
}

export async function waitFor(check, what) {
    for (let i = 0; i < 200; i++) {
        if (check()) return;
        await tick();
    }
    throw new Error('timed out waiting for ' + what);
}

/**
 * Load the page with a rigged shoe. `stack` is dealt in order: player, dealer,
 * player, dealer hole, then every later draw (split cards, hit cards).
 */
export async function bootPage(stack, bet100s = 0, opts = {}) {
    const page = html.replace(/<script src="[^"]+"><\/script>/g, '');
    const dom = new JSDOM(page, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'http://localhost/' });
    open.push(dom);
    const { window } = dom;
    await waitFor(() => window.document.readyState === 'complete', 'page load');

    // Tutorial already seen (unless freshTutorial), and no animation waits.
    // opts.storage presets more localStorage keys before the page starts.
    if (!opts.freshTutorial) window.localStorage.setItem('bj-learn-tutorial-v1', 'done');
    for (const [k, v] of Object.entries(opts.storage || {})) window.localStorage.setItem(k, v);
    window.setTimeout = (fn, ms, ...args) => setTimeout(fn, 0, ...args);
    window.__stack = stack;

    const run = (src) => {
        const el = window.document.createElement('script');
        el.textContent = src;
        window.document.body.appendChild(el);
    };
    for (const file of scripts) {
        if (file === 'js/app.js') {
            // The rigged shoe: filler at the bottom, the stack on top.
            run(`Shoe.prototype.shuffle = function () {
                const filler = [];
                for (let i = 0; i < 300; i++) filler.push(new Card('2', '\u2660'));
                const top = window.__stack.map((r) => new Card(r, '\u2665')).reverse();
                this.cards = filler.concat(top);
            };`);
        }
        run(fs.readFileSync(path.join(root, file), 'utf8'));
    }
    window.document.dispatchEvent(new window.Event('DOMContentLoaded'));

    const doc = window.document;
    const $ = (id) => doc.getElementById(id);
    const page$ = {
        window,
        $,
        $$: (sel) => [...doc.querySelectorAll(sel)],
        click: (id) => $(id).dispatchEvent(new window.MouseEvent('click', { bubbles: true })),
        verdict: () => $('feedback-text').textContent,
        because: () => $('explanation-text').textContent,
        note: () => $('spot-note').textContent,
        why: () => ($('why-card').hidden ? '' : $('why-card').textContent),
    };

    for (let i = 0; i < bet100s; i++) page$.$$('.bet-btn')[3].dispatchEvent(new window.MouseEvent('click', { bubbles: true }));

    if (opts.deal === false) return page$;

    // Deal and wait for the first decision.
    page$.click('deal-btn');
    await waitFor(() => $('player-cards').children.length >= 2 && $('dealer-cards').children.length >= 2, 'the deal animation');
    await settle();
    return page$;
}

