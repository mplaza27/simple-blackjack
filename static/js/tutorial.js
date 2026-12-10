/**
 * Landing tutorial: a short guided walkthrough.
 * Each step spotlights the real UI element it talks about with a glowing ring.
 * The steps, storage and navigation helpers are pure so they can be tested.
 * The DOM part only runs in a browser.
 */

const Tutorial = (() => {
    const STORAGE_KEY = 'bj-learn-tutorial-v1';

    // Every text block is at most two short sentences.
    const STEPS = [
        {
            id: 'purpose',
            title: 'What this is for',
            text: 'Learn basic strategy and light Hi-Lo counting. Chips are play money, never real.',
            target: '.chips',
            button: 'Next',
        },
        {
            id: 'play',
            title: 'Play a hand',
            text: 'Press Deal to start a hand. Hints stay hidden until you ask.',
            target: '#deal-btn',
            action: true,
            button: 'Tap here',
        },
        {
            id: 'check',
            title: 'Check yourself',
            text: 'If you get stuck, tap Coach for the best move. It restarts that spot, so try first.',
            target: '#hint-btn',
            button: 'Next',
        },
        {
            id: 'progress',
            title: 'Your progress bar',
            text: 'Get a spot right 2 times in a row with no hint. Each mastered spot fills the bar.',
            target: '#progress-panel',
            button: 'Next',
        },
        {
            id: 'where',
            title: 'Where to go next',
            text: 'Use Drill for weak spots and Summary for misses. Count checks pop up as you play.',
            target: '.mode-buttons',
            // Drill and Summary are hidden while a hand is in progress.
            waitText: 'Finish this hand first. Then Drill and Summary show up.',
            button: 'Got it',
        },
    ];

    function countSentences(text) {
        return (String(text).match(/[.!?](\s|$)/g) || []).length;
    }

    /**
     * Pick the edge the card sits on so it never covers the glow ring or the
     * TAP HERE tag. Prefers the bottom. rect is the target rect in viewport
     * pixels. withTag is true when the tag sits above the target.
     * Returns 'bottom' or 'top'.
     */
    function chooseCardSide(rect, cardHeight, viewportHeight, withTag) {
        const edge = 12; // card distance from the screen edge
        const ring = 6; // ring padding around the target
        const gap = 24; // room for the glow
        const tag = withTag ? 36 : 0;
        const clearBottom = (viewportHeight - edge - cardHeight) - (rect.bottom + ring);
        const clearTop = (rect.top - ring - tag) - (edge + cardHeight);
        if (clearBottom >= gap) return 'bottom';
        if (clearTop >= gap) return 'top';
        return clearTop > clearBottom ? 'top' : 'bottom';
    }

    function clampIndex(i, n) {
        n = n === undefined ? STEPS.length : n;
        if (i < 0) return 0;
        if (i > n - 1) return n - 1;
        return i;
    }

    function wasSeen(storage) {
        try {
            return !!storage && storage.getItem(STORAGE_KEY) === 'done';
        } catch (e) {
            return false;
        }
    }

    function markSeen(storage) {
        try {
            if (!storage) return false;
            storage.setItem(STORAGE_KEY, 'done');
            return true;
        } catch (e) {
            return false;
        }
    }

    /** First visit auto-starts. Afterwards only the How it works button opens it. */
    function shouldAutoStart(storage) {
        return !wasSeen(storage);
    }

    // ── DOM ──

    const view = { open: false, index: 0, card: null, ring: null, tag: null, dim: null, opener: null, timer: null, target: null, targetListener: null, wasVisible: false };

    function storage() {
        try {
            return window.localStorage;
        } catch (e) {
            return null;
        }
    }

    function isVisible(el) {
        if (!el) return false;
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
    }

    function build() {
        const dim = document.createElement('div');
        dim.className = 'tut-dim';
        dim.hidden = true;

        const ring = document.createElement('div');
        ring.className = 'tut-ring';
        ring.hidden = true;
        ring.setAttribute('aria-hidden', 'true');

        const tag = document.createElement('div');
        tag.className = 'tut-tag';
        tag.hidden = true;
        tag.setAttribute('aria-hidden', 'true');
        tag.textContent = 'TAP HERE \u25bc';

        const card = document.createElement('div');
        card.className = 'tut-card';
        // A non-modal dialog on purpose: the page behind must stay clickable
        // (the Deal and Coach steps ask the player to use the real buttons),
        // so no aria-modal. Focus is kept inside the card by the Tab handler.
        card.setAttribute('role', 'dialog');
        card.setAttribute('aria-labelledby', 'tut-title');
        card.setAttribute('aria-describedby', 'tut-text');
        card.hidden = true;
        card.innerHTML =
            '<div class="tut-step" id="tut-step"></div>' +
            '<h2 class="tut-title" id="tut-title"></h2>' +
            '<p class="tut-text" id="tut-text"></p>' +
            '<button type="button" class="tut-main" id="tut-main"></button>' +
            '<div class="tut-nav">' +
            '<button type="button" class="tut-small" id="tut-back">Back</button>' +
            '<ol class="tut-dots" id="tut-dots" aria-label="Tutorial steps"></ol>' +
            '<button type="button" class="tut-small" id="tut-skip" aria-label="Skip the tutorial">Skip</button>' +
            '</div>';

        document.body.appendChild(dim);
        document.body.appendChild(ring);
        document.body.appendChild(tag);
        document.body.appendChild(card);
        view.dim = dim;
        view.ring = ring;
        view.tag = tag;
        view.card = card;

        card.querySelector('#tut-back').addEventListener('click', () => go(view.index - 1));
        card.querySelector('#tut-skip').addEventListener('click', () => close());
        card.querySelector('#tut-main').addEventListener('click', onMain);
    }

    function onMain() {
        const step = STEPS[view.index];
        if (step.action && view.target && isVisible(view.target)) {
            // Do the real action for the player. The listener on the target moves on.
            view.target.click();
            return;
        }
        if (view.index >= STEPS.length - 1) close();
        else go(view.index + 1);
    }

    function detachTarget() {
        if (view.target && view.targetListener) {
            view.target.removeEventListener('click', view.targetListener, true);
        }
        view.target = null;
        view.targetListener = null;
    }

    /** Bring an off-screen target into view. Runs when a target first shows. */
    function revealTarget(t) {
        const r = t.getBoundingClientRect();
        if (r.top < 0 || r.bottom > window.innerHeight) {
            t.scrollIntoView({ block: 'center', behavior: 'auto' });
        }
    }

    /**
     * Draw the ring and tag around the target and put the card where it does
     * not cover them. Runs on every step, scroll, resize and timer tick, so a
     * target that appears later (Coach shows only after the deal) is found.
     */
    function place() {
        if (!view.open) return;
        const t = view.target;
        const ring = view.ring;
        const card = view.card;
        const step0 = STEPS[view.index];
        if (step0.waitText) {
            const textEl = card.querySelector('#tut-text');
            const want = isVisible(t) ? step0.text : step0.waitText;
            if (textEl.textContent !== want) textEl.textContent = want;
        }
        if (!t || !isVisible(t)) {
            view.wasVisible = false;
            ring.hidden = true;
            view.tag.hidden = true;
            view.dim.hidden = false;
            card.classList.remove('tut-card-top');
            return;
        }
        if (!view.wasVisible) {
            view.wasVisible = true;
            revealTarget(t);
        }
        const r = t.getBoundingClientRect();
        const pad = 6;
        ring.hidden = false;
        view.dim.hidden = true;
        ring.style.left = (r.left - pad) + 'px';
        ring.style.top = (r.top - pad) + 'px';
        ring.style.width = (r.width + pad * 2) + 'px';
        ring.style.height = (r.height + pad * 2) + 'px';

        const step = STEPS[view.index];
        const side = chooseCardSide(r, card.offsetHeight, window.innerHeight, !!step.action);
        card.classList.toggle('tut-card-top', side === 'top');

        if (step.action) {
            view.tag.hidden = false;
            view.tag.style.left = (r.left + r.width / 2) + 'px';
            view.tag.style.top = Math.max(4, r.top - pad - 30) + 'px';
        } else {
            view.tag.hidden = true;
        }
    }

    function render() {
        const step = STEPS[view.index];
        const card = view.card;
        card.querySelector('#tut-step').textContent = 'Step ' + (view.index + 1) + ' of ' + STEPS.length;
        card.querySelector('#tut-title').textContent = step.title;
        card.querySelector('#tut-text').textContent = step.text;

        detachTarget();
        const target = step.target ? document.querySelector(step.target) : null;
        view.target = target;
        const live = isVisible(target);
        const main = card.querySelector('#tut-main');
        main.textContent = step.action && live ? 'Tap here' : (view.index >= STEPS.length - 1 ? 'Got it' : 'Next');
        main.classList.toggle('tut-main-action', !!(step.action && live));

        if (step.action && live) {
            view.targetListener = () => {
                setTimeout(() => {
                    if (view.open && STEPS[view.index] === step) go(view.index + 1);
                }, 0);
            };
            target.addEventListener('click', view.targetListener, true);
        }

        card.querySelector('#tut-back').disabled = view.index === 0;

        const dots = card.querySelector('#tut-dots');
        dots.innerHTML = '';
        STEPS.forEach((s, i) => {
            const li = document.createElement('li');
            li.className = 'tut-dot' + (i === view.index ? ' tut-dot-on' : '') + (i < view.index ? ' tut-dot-done' : '');
            if (i === view.index) li.setAttribute('aria-current', 'step');
            li.setAttribute('aria-label', 'Step ' + (i + 1) + ': ' + s.title);
            dots.appendChild(li);
        });

        view.wasVisible = false; // place() scrolls the target into view
        place();
        main.focus();
    }

    function go(i) {
        if (i >= STEPS.length) {
            close();
            return;
        }
        view.index = clampIndex(i);
        render();
    }

    /**
     * The element Tab should focus next. `items` is the visit order: the card
     * buttons, then the spotlighted target. The order wraps, so forward Tab
     * from the last card button reaches the target and the target wraps back
     * to the card. Pure: no DOM reads, so it is unit-tested.
     */
    function nextTabStop(items, active, backwards) {
        if (!items || !items.length) return null;
        const at = items.indexOf(active);
        if (at === -1) return backwards ? items[items.length - 1] : items[0];
        const step = backwards ? -1 : 1;
        return items[(at + step + items.length) % items.length];
    }

    function onKey(e) {
        if (!view.open) return;
        if (e.key === 'Escape') {
            e.preventDefault();
            close();
            return;
        }
        if (e.key !== 'Tab') return;
        // Keep focus inside the card and the spotlighted target.
        const cardItems = Array.prototype.filter.call(
            view.card.querySelectorAll('button'),
            (b) => !b.disabled
        );
        let targetItems = [];
        if (view.target && isVisible(view.target)) {
            if (view.target.matches && view.target.matches('button:not(:disabled), [tabindex="0"], a[href], input:not(:disabled)')) {
                targetItems = [view.target];
            } else if (view.target.querySelectorAll) {
                targetItems = Array.prototype.filter.call(
                    view.target.querySelectorAll('button:not(:disabled), [tabindex="0"], a[href], input:not(:disabled)'),
                    (el) => isVisible(el)
                );
            }
        }
        const items = cardItems.concat(targetItems);
        if (!items.length) return;
        // The card is the last node in <body> and the target sits earlier, so
        // the browser's own Tab order would skip the target or leave the page.
        // Move focus ourselves every time.
        e.preventDefault();
        const next = nextTabStop(items, document.activeElement, e.shiftKey);
        if (next) next.focus();
    }

    function open(startAt) {
        if (view.open) return;
        if (!view.card) build();
        view.open = true;
        view.opener = document.activeElement;
        view.index = clampIndex(startAt || 0);
        view.card.hidden = false;
        document.body.classList.add('tut-open');
        document.addEventListener('keydown', onKey, true);
        window.addEventListener('resize', place);
        window.addEventListener('scroll', place, true);
        view.timer = setInterval(place, 250); // targets move during deal animations
        render();
    }

    function close() {
        if (!view.open) return;
        view.open = false;
        detachTarget();
        clearInterval(view.timer);
        document.removeEventListener('keydown', onKey, true);
        window.removeEventListener('resize', place);
        window.removeEventListener('scroll', place, true);
        view.card.hidden = true;
        view.ring.hidden = true;
        view.tag.hidden = true;
        view.dim.hidden = true;
        document.body.classList.remove('tut-open');
        markSeen(storage());
        const back = view.opener && document.contains(view.opener) ? view.opener : document.getElementById('how-btn');
        if (back && back.focus) back.focus();
    }

    function init() {
        const how = document.getElementById('how-btn');
        if (how) how.addEventListener('click', () => open(0));
        if (shouldAutoStart(storage())) setTimeout(() => open(0), 400);
    }

    if (typeof document !== 'undefined') {
        document.addEventListener('DOMContentLoaded', init);
    }

    return {
        STORAGE_KEY,
        STEPS,
        nextTabStop,
        countSentences,
        chooseCardSide,
        clampIndex,
        wasSeen,
        markSeen,
        shouldAutoStart,
        open,
        close,
    };
})();

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { Tutorial };
}
