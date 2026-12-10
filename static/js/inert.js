/**
 * Make the page inert behind an overlay (the tutorial or the strategy chart).
 * lock() marks every direct child of <body> except the ones you pass in as
 * inert and aria-hidden. The release function it returns puts each element
 * back exactly as it was, even if it already had inert or aria-hidden set.
 * Locks can nest: an element is only restored when the last lock on it is
 * released, in any order. The first lock records the original state.
 * CSS adds pointer-events:none for [inert] so old browsers are covered too.
 */
const Inert = (() => {
    const SKIP = /^(SCRIPT|STYLE|LINK|META)$/;
    // element -> { count, inert, aria }: the original state and how many locks hold it.
    const held = new Map();

    function lock(except) {
        const keep = new Set((except || []).filter(Boolean));
        const mine = [];
        for (const el of Array.from(document.body.children)) {
            if (keep.has(el) || SKIP.test(el.tagName)) continue;
            let rec = held.get(el);
            if (!rec) {
                rec = { count: 0, inert: el.hasAttribute('inert'), aria: el.getAttribute('aria-hidden') };
                held.set(el, rec);
            }
            rec.count++;
            mine.push(el);
            el.setAttribute('inert', '');
            el.setAttribute('aria-hidden', 'true');
        }
        let released = false;
        return function release() {
            if (released) return;
            released = true;
            for (const el of mine) {
                const rec = held.get(el);
                if (!rec || --rec.count > 0) continue;
                held.delete(el);
                if (!rec.inert) el.removeAttribute('inert');
                if (rec.aria === null) el.removeAttribute('aria-hidden');
                else el.setAttribute('aria-hidden', rec.aria);
            }
        };
    }

    return { lock };
})();

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { Inert };
}
