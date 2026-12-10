/**
 * Inert.lock on its own: exact restore, and nested locks (re-entrancy).
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { JSDOM } from 'jsdom';
import { Inert } from '../../static/js/inert.js';

let a, b, c;

beforeEach(() => {
    const dom = new JSDOM('<body><div id="a"></div><div id="b" aria-hidden="false"></div><div id="c" inert></div><script></script></body>');
    globalThis.document = dom.window.document;
    [a, b, c] = ['a', 'b', 'c'].map((id) => document.getElementById(id));
});

const state = (el) => [el.hasAttribute('inert'), el.getAttribute('aria-hidden')];

describe('Inert.lock', () => {
    it('inerts everything except the kept elements, and restores each exactly', () => {
        const release = Inert.lock([a]);
        expect(state(a)).toEqual([false, null]);
        expect(state(b)).toEqual([true, 'true']);
        expect(state(c)).toEqual([true, 'true']);
        expect(document.querySelector('script').hasAttribute('inert')).toBe(false);
        release();
        expect(state(a)).toEqual([false, null]);
        expect(state(b)).toEqual([false, 'false']);
        expect(state(c)).toEqual([true, null]);
    });

    it('release is safe to call twice', () => {
        const release = Inert.lock([]);
        release();
        release();
        expect(state(b)).toEqual([false, 'false']);
    });

    it('nested locks: inner release keeps the outer lock, outer release restores the original', () => {
        const outer = Inert.lock([a]);
        const inner = Inert.lock([b]);
        inner();
        expect(state(b)).toEqual([true, 'true']);
        expect(state(c)).toEqual([true, 'true']);
        outer();
        expect(state(a)).toEqual([false, null]);
        expect(state(b)).toEqual([false, 'false']);
        expect(state(c)).toEqual([true, null]);
    });

    it('nested locks released in the other order still restore the original state', () => {
        const outer = Inert.lock([a]);
        const inner = Inert.lock([b]);
        outer();
        expect(state(a)).toEqual([true, 'true']); // still held by the inner lock
        expect(state(b)).toEqual([false, 'false']);
        inner();
        expect(state(a)).toEqual([false, null]);
        expect(state(b)).toEqual([false, 'false']);
        expect(state(c)).toEqual([true, null]);
    });
});
