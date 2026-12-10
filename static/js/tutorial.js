/**
 * Landing tutorial: a short click-through. The player only presses Next,
 * Back or Skip. While it is open the rest of the page is inert, so nothing
 * behind it can be pressed and nothing can break the tutorial.
 * Each step softly outlines the real area it talks about.
 * The steps, storage and navigation helpers are pure so they can be tested.
 * The DOM part only runs in a browser.
 */

const Tutorial = (() => {
    const STORAGE_KEY = 'bj-learn-tutorial-v1';
    const HOW_KEY = 'bj-learn-howlink-v1';

    // Every text block is at most two short sentences. No step asks the
    // player to press anything on the page.
    const STEPS = [
        {
            id: 'purpose',
            title: 'What this is for',
            text: 'Learn basic strategy and light Hi-Lo counting. Chips are play money, never real.',
            target: '.top-left',
        },
        {
            id: 'value',
            title: 'How to get value',
            text: 'Think before each move, then read the feedback. Use Coach only when stuck.',
            target: '#player-area',
        },
        {
            id: 'progress',
            title: 'Your progress bar',
            text: 'Get a spot right 2 times in a row with no hint. Each mastered spot fills the bar.',
            target: '#progress-panel',
        },
        {
            id: 'where',
            title: 'Drill and Summary',
            text: 'They sit under the Deal button between hands. Drill trains weak spots and Summary lists misses.',
            target: '.mode-buttons',
        },
        {
            id: 'ready',
            title: 'You are ready',
            text: 'Deal a hand whenever you like. Open this again from Help in the footer.',
            target: '#help-btn',
        },
    ];

    function countSentences(text) {
        return (String(text).match(/[.!?](\s|$)/g) || []).length;
    }

    /**
     * Pick the edge the card sits on so it never covers the outline.
     * Prefers the bottom. rect is the target rect in viewport pixels.
     * Returns 'bottom' or 'top'.
     */
    function chooseCardSide(rect, cardHeight, viewportHeight) {
        const edge = 12; // card distance from the screen edge
        const ring = 6; // outline padding around the target
        const gap = 24; // breathing room
        const clearBottom = (viewportHeight - edge - cardHeight) - (rect.bottom + ring);
        const clearTop = (rect.top - ring) - (edge + cardHeight);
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

    /** First visit auto-starts. Afterwards only How it works or Help opens it. */
    function shouldAutoStart(storage) {
        return !wasSeen(storage);
    }

    /** The "How it works" link can be hidden. The choice is remembered. */
    function isHowLinkHidden(storage) {
        try {
            return !!storage && storage.getItem(HOW_KEY) === 'hidden';
        } catch (e) {
            return false;
        }
    }

    function setHowLinkHidden(storage, hidden) {
        try {
            if (!storage) return false;
            if (hidden) storage.setItem(HOW_KEY, 'hidden');
            else storage.removeItem(HOW_KEY);
            return true;
        } catch (e) {
            return false;
        }
    }

    // ── DOM ──

    const view = { open: false, index: 0, card: null, ring: null, dim: null, opener: null, timer: null, target: null, release: null };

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

        const card = document.createElement('div');
        card.className = 'tut-card';
        // The rest of the page is inert while this is open, so it is a real modal.
        card.setAttribute('role', 'dialog');
        card.setAttribute('aria-modal', 'true');
        card.setAttribute('aria-labelledby', 'tut-title');
        card.setAttribute('aria-describedby', 'tut-text');
        card.hidden = true;
        card.innerHTML =
            '<div class="tut-top">' +
            '<div class="tut-step" id="tut-step"></div>' +
            '<button type="button" class="tut-skip" id="tut-skip" aria-label="Skip the tutorial">Skip</button>' +
            '</div>' +
            '<h2 class="tut-title" id="tut-title"></h2>' +
            '<p class="tut-text" id="tut-text"></p>' +
            '<div class="tut-nav">' +
            '<button type="button" class="tut-back" id="tut-back">Back</button>' +
            '<button type="button" class="tut-main" id="tut-main"></button>' +
            '</div>';

        document.body.appendChild(dim);
        document.body.appendChild(ring);
        document.body.appendChild(card);
        view.dim = dim;
        view.ring = ring;
        view.card = card;

        card.querySelector('#tut-back').addEventListener('click', () => go(view.index - 1));
        card.querySelector('#tut-skip').addEventListener('click', () => close());
        card.querySelector('#tut-main').addEventListener('click', onMain);
    }

    function onMain() {
        if (view.index >= STEPS.length - 1) close();
        else go(view.index + 1);
    }

    /** Bring an off-screen target into view. Runs when a target first shows. */
    function revealTarget(t) {
        const r = t.getBoundingClientRect();
        if (r.top < 0 || r.bottom > window.innerHeight) {
            t.scrollIntoView({ block: 'center', behavior: 'auto' });
        }
    }

    let revealed = false;

    /**
     * Draw the outline around the target and put the card where it does not
     * cover it. Runs on every step, scroll and resize. A target that is
     * hidden right now (Drill and Summary mid-hand) just gets no outline.
     */
    function place() {
        if (!view.open) return;
        const t = view.target;
        const ring = view.ring;
        const card = view.card;
        if (!t || !isVisible(t)) {
            revealed = false;
            ring.hidden = true;
            view.dim.hidden = false;
            card.classList.remove('tut-card-top');
            return;
        }
        if (!revealed) {
            revealed = true;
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
        card.classList.toggle('tut-card-top', chooseCardSide(r, card.offsetHeight, window.innerHeight) === 'top');
    }

    function render() {
        const step = STEPS[view.index];
        const card = view.card;
        card.querySelector('#tut-step').textContent = 'Step ' + (view.index + 1) + ' of ' + STEPS.length;
        card.querySelector('#tut-title').textContent = step.title;
        card.querySelector('#tut-text').textContent = step.text;
        view.target = step.target ? document.querySelector(step.target) : null;
        const main = card.querySelector('#tut-main');
        main.textContent = view.index >= STEPS.length - 1 ? 'Done' : 'Next';
        card.querySelector('#tut-back').disabled = view.index === 0;
        revealed = false; // place() scrolls the target into view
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
     * The element Tab should focus next. `items` is the visit order. The
     * order wraps, so Tab never leaves the card. Pure: no DOM reads.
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
        // The card is the only live thing on the page: keep Tab inside it.
        const items = Array.prototype.filter.call(view.card.querySelectorAll('button'), (b) => !b.disabled);
        if (!items.length) return;
        e.preventDefault();
        const next = nextTabStop(items, document.activeElement, e.shiftKey);
        if (next) next.focus();
    }

    function open(startAt) {
        if (view.open) return;
        // The chart is a modal of its own. Close it first so it is never left behind.
        if (typeof ProgressUI !== 'undefined' && ProgressUI.closeChart) ProgressUI.closeChart({ restoreFocus: false });
        if (!view.card) build();
        view.open = true;
        view.opener = document.activeElement;
        view.index = clampIndex(startAt || 0);
        view.card.hidden = false;
        document.body.classList.add('tut-open');
        view.release = Inert.lock([view.dim, view.ring, view.card]);
        document.addEventListener('keydown', onKey, true);
        window.addEventListener('resize', place);
        window.addEventListener('scroll', place, true);
        view.timer = setInterval(place, 250);
        render();
    }

    function close() {
        if (!view.open) return;
        view.open = false;
        clearInterval(view.timer);
        document.removeEventListener('keydown', onKey, true);
        window.removeEventListener('resize', place);
        window.removeEventListener('scroll', place, true);
        view.card.hidden = true;
        view.ring.hidden = true;
        view.dim.hidden = true;
        document.body.classList.remove('tut-open');
        if (view.release) view.release();
        view.release = null;
        markSeen(storage());
        const opener = view.opener;
        const usable = opener && opener !== document.body && document.contains(opener) && !opener.closest('[hidden]');
        const back = usable ? opener : document.getElementById('help-btn');
        if (back && back.focus) back.focus();
    }

    function applyHowLink() {
        const hidden = isHowLinkHidden(storage());
        const wrap = document.getElementById('how-wrap');
        if (wrap) wrap.hidden = hidden;
        // The undo lives in the footer, next to Help, only while the link is hidden.
        const show = document.getElementById('how-show-btn');
        if (show) show.hidden = !hidden;
    }

    function init() {
        const how = document.getElementById('how-btn');
        if (how) how.addEventListener('click', () => open(0));
        const help = document.getElementById('help-btn');
        if (help) help.addEventListener('click', () => open(0));
        const hide = document.getElementById('how-hide-btn');
        if (hide) {
            hide.addEventListener('click', () => {
                setHowLinkHidden(storage(), true);
                applyHowLink();
                if (help) help.focus();
            });
        }
        const show = document.getElementById('how-show-btn');
        if (show) {
            show.addEventListener('click', () => {
                setHowLinkHidden(storage(), false);
                applyHowLink();
                const how = document.getElementById('how-btn');
                if (how) how.focus();
            });
        }
        applyHowLink();
        if (shouldAutoStart(storage())) {
            // Remember at once, so a reload mid-tutorial does not start it again.
            markSeen(storage());
            setTimeout(() => open(0), 400);
        }
    }

    if (typeof document !== 'undefined') {
        document.addEventListener('DOMContentLoaded', init);
    }

    return {
        STORAGE_KEY,
        HOW_KEY,
        STEPS,
        nextTabStop,
        countSentences,
        chooseCardSide,
        clampIndex,
        wasSeen,
        markSeen,
        shouldAutoStart,
        isHowLinkHidden,
        setHowLinkHidden,
        open,
        close,
    };
})();

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { Tutorial };
}
