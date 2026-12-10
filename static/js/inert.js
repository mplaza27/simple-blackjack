/**
 * Make the page inert behind an overlay (the tutorial or the strategy chart).
 * lock() marks every direct child of <body> except the ones you pass in as
 * inert and aria-hidden. The release function it returns puts each element
 * back exactly as it was, even if it already had inert or aria-hidden set.
 * CSS adds pointer-events:none for [inert] so old browsers are covered too.
 */
const Inert = (() => {
    const SKIP = /^(SCRIPT|STYLE|LINK|META)$/;

    function lock(except) {
        const keep = new Set((except || []).filter(Boolean));
        const saved = [];
        for (const el of Array.from(document.body.children)) {
            if (keep.has(el) || SKIP.test(el.tagName)) continue;
            saved.push({ el, inert: el.hasAttribute('inert'), aria: el.getAttribute('aria-hidden') });
            el.setAttribute('inert', '');
            el.setAttribute('aria-hidden', 'true');
        }
        let released = false;
        return function release() {
            if (released) return;
            released = true;
            for (const s of saved) {
                if (!s.inert) s.el.removeAttribute('inert');
                if (s.aria === null) s.el.removeAttribute('aria-hidden');
                else s.el.setAttribute('aria-hidden', s.aria);
            }
        };
    }

    return { lock };
})();

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { Inert };
}
