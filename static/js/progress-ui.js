/**
 * DOM for the learning progress: progress bar, rank, level, streak,
 * strategy heat map, level list, level-up banner and the "Why" card.
 * All numbers come from Progress; this file only draws them.
 */

const ProgressUI = {
    el: {},
    _bannerTimer: null,
    _chartOpen: false,
    _release: null,
    _opener: null,
    _onKey: null,
    _downOnBackdrop: false,
    _scrollSaved: null,

    init() {
        const $ = (id) => document.getElementById(id);
        this.el = {
            panel: $('progress-panel'),
            rank: $('rank-name'),
            level: $('level-name'),
            streak: $('streak-display'),
            bar: $('progress-bar'),
            fill: $('progress-fill'),
            text: $('progress-text'),
            chartBtn: $('chart-toggle-btn'),
            chart: $('progress-chart'),
            chartClose: $('chart-close-btn'),
            heat: $('heat-map'),
            levels: $('level-list'),
            resetBtn: $('reset-progress-btn'),
            resetConfirm: $('reset-progress-confirm'),
            banner: $('levelup-banner'),
            drillLevels: $('drill-levels'),
        };
        this._chartOpen = false;
        this._release = null;
        // Outside click or tap: the press and the release must both land on the
        // backdrop itself, so a drag that ends there does not close the chart.
        this._downOnBackdrop = false;
        if (this.el.chart) {
            this.el.chart.addEventListener('pointerdown', (ev) => {
                this._downOnBackdrop = ev.target === this.el.chart;
            });
            this.el.chart.addEventListener('pointerup', (ev) => {
                const both = this._downOnBackdrop && ev.target === this.el.chart;
                this._downOnBackdrop = false;
                if (both) this.closeChart();
            });
        }
        if (this.el.chartClose) this.el.chartClose.addEventListener('click', () => this.closeChart());
    },

    /** Update bar, rank, level and streak. Rebuild the chart if it is open. */
    render(state) {
        const e = this.el;
        if (!e.panel) return;
        const pct = Progress.overallPercent(state);
        const label = pct + '% of basic strategy learned';
        e.fill.style.width = pct + '%';
        e.bar.setAttribute('aria-valuenow', String(pct));
        e.bar.setAttribute('aria-valuetext', label);
        e.text.textContent = label;
        e.rank.textContent = Progress.rankFor(pct);

        const level = Progress.LEVELS[state.maxLevel - 1];
        e.level.textContent = 'Level ' + level.id + ': ' + level.name;
        e.streak.textContent = 'Streak: ' + state.streak;
        e.streak.title = 'Best streak: ' + state.bestStreak;

        if (this._chartOpen) this.renderChart(state);
        this.renderDrillLevels(state);
    },

    toggleChart(state) {
        if (this._chartOpen) this.closeChart();
        else this.openChart(state);
    },

    /** Open the chart as a modal. Everything behind it goes inert. */
    openChart(state) {
        const e = this.el;
        if (this._chartOpen || !e.chart) return;
        if (typeof document !== 'undefined' && document.body.classList.contains('tut-open')) return;
        this._chartOpen = true;
        this._opener = document.activeElement && document.activeElement !== document.body ? document.activeElement : e.chartBtn;
        this.renderChart(state);
        e.chart.hidden = false;
        e.chartBtn.setAttribute('aria-expanded', 'true');
        this._release = Inert.lock([e.chart]);
        this._lockScroll();
        this._onKey = (ev) => this._handleKey(ev);
        document.addEventListener('keydown', this._onKey, true);
        e.chart.querySelector('.chart-sheet').scrollTop = 0;
        e.chartClose.focus();
    },

    /** Close the chart, restore the page and return focus to the opener. */
    closeChart(opts) {
        const e = this.el;
        if (!this._chartOpen) return;
        this._chartOpen = false;
        e.chart.hidden = true;
        e.chartBtn.setAttribute('aria-expanded', 'false');
        if (this._release) this._release();
        this._release = null;
        this._unlockScroll();
        document.removeEventListener('keydown', this._onKey, true);
        this._onKey = null;
        this.showResetConfirm(false);
        const back = this._opener && document.contains(this._opener) ? this._opener : e.chartBtn;
        this._opener = null;
        if (!(opts && opts.restoreFocus === false) && back && back.focus) back.focus();
    },

    /** Stop the page behind the sheet from scrolling. Restored on close. */
    _lockScroll() {
        const root = document.documentElement;
        this._scrollSaved = { body: document.body.style.overflow, root: root.style.overflow };
        document.body.style.overflow = 'hidden';
        root.style.overflow = 'hidden';
    },

    _unlockScroll() {
        if (!this._scrollSaved) return;
        document.body.style.overflow = this._scrollSaved.body;
        document.documentElement.style.overflow = this._scrollSaved.root;
        this._scrollSaved = null;
    },

    _handleKey(ev) {
        if (!this._chartOpen) return;
        if (ev.key === 'Escape') {
            ev.preventDefault();
            this.closeChart();
            return;
        }
        if (ev.key !== 'Tab') return;
        // Keep Tab inside the dialog.
        const items = Array.prototype.filter.call(
            this.el.chart.querySelectorAll('button'),
            (b) => !b.disabled && !b.closest('[hidden]')
        );
        if (!items.length) return;
        const at = items.indexOf(document.activeElement);
        if (ev.shiftKey && at <= 0) {
            ev.preventDefault();
            items[items.length - 1].focus();
        } else if (!ev.shiftKey && at === items.length - 1) {
            ev.preventDefault();
            items[0].focus();
        } else if (at === -1) {
            ev.preventDefault();
            items[0].focus();
        }
    },

    _levelRowText(lv) {
        const st = lv.complete ? 'Done' : lv.unlocked ? 'Open' : 'Locked';
        return 'Level ' + lv.id + ' ' + lv.name + ': ' + lv.mastered + '/' + lv.total + ' (' + st + ')';
    },

    /** Heat map of every strategy cell plus the level list. */
    renderChart(state) {
        const e = this.el;
        if (!e.heat) return;
        const titles = { hard: 'Hard totals', soft: 'Soft totals', pair: 'Pairs' };
        const icons = { mastered: '\u2713', review: '!', learning: '~', untouched: '\u00b7' };
        const words = { mastered: 'mastered', review: 'needs review', learning: 'learning', untouched: 'not seen yet' };
        let html = '';
        for (const kind of ['hard', 'soft', 'pair']) {
            html += '<table class="heat" aria-label="' + titles[kind] + ' progress">';
            html += '<caption>' + titles[kind] + '</caption><thead><tr><th scope="col"></th>';
            for (const d of Progress.DEALERS) html += '<th scope="col">' + d + '</th>';
            html += '</tr></thead><tbody>';
            for (const row of Progress.ROWS[kind]) {
                html += '<tr><th scope="row">' + Progress.rowLabel(kind, row) + '</th>';
                // A merged cell covers several dealer columns: draw each run once, wide.
                // A cell can have two runs (the tens pair skips 5 and 6).
                const dealers = Progress.DEALERS;
                for (let i = 0; i < dealers.length;) {
                    const cell = Progress.cellAt(kind, row, dealers[i]);
                    let run = 1;
                    while (i + run < dealers.length && Progress.cellAt(kind, row, dealers[i + run]) === cell) run++;
                    i += run;
                    const st = Progress.cellStatus(state, cell.key);
                    // Merged spots share one close-call entry, so the first dealer speaks for all.
                    const close = Explain.isCloseCall(kind + ':' + row + ':' + cell.cols[0]);
                    const label = Progress.cellLabel(cell) + ': ' + words[st] + (close ? ', close call' : '');
                    const span = run > 1 ? ' colspan="' + run + '"' : '';
                    html += '<td class="hm hm-' + st + (close ? ' hm-close' : '') + '"' + span +
                        ' title="' + label + '" aria-label="' + label + '">' +
                        icons[st] + (close ? '<sup>\u2248</sup>' : '') + '</td>';
                }
                html += '</tr>';
            }
            html += '</tbody></table>';
        }
        e.heat.innerHTML = html;
        this._fillLevelList(e.levels, state);
    },

    _fillLevelList(container, state) {
        if (!container) return;
        container.innerHTML = '';
        for (const lv of Progress.levelStatus(state)) {
            const li = document.createElement('li');
            li.className = 'level-row' + (lv.unlocked ? '' : ' level-locked') + (lv.id === state.maxLevel ? ' level-current' : '');
            const name = document.createElement('div');
            name.className = 'level-row-name';
            name.textContent = (lv.unlocked ? '' : '\ud83d\udd12 ') + this._levelRowText(lv);
            const goal = document.createElement('div');
            goal.className = 'level-row-goal';
            goal.textContent = lv.goal;
            li.appendChild(name);
            li.appendChild(goal);
            container.appendChild(li);
        }
    },

    /** Drill shows the level goals. */
    renderDrillLevels(state) {
        const c = this.el.drillLevels;
        if (!c) return;
        const lv = Progress.levelStatus(state)[state.maxLevel - 1];
        c.innerHTML = '';
        const head = document.createElement('div');
        head.className = 'drill-goal-title';
        head.textContent = 'Goal, level ' + lv.id + ': ' + lv.name;
        const goal = document.createElement('div');
        goal.className = 'drill-goal-text';
        goal.textContent = lv.goal;
        const nums = document.createElement('div');
        nums.className = 'drill-goal-num';
        const review = Progress.reviewCount(state);
        nums.textContent = lv.mastered + ' of ' + lv.total + ' mastered. Reach ' + Progress.UNLOCK_PERCENT + '% to unlock the next level.' +
            (review ? ' ' + review + (review === 1 ? ' spot needs' : ' spots need') + ' review.' : '');
        const list = document.createElement('ul');
        list.className = 'level-list drill-level-list';
        this._fillLevelList(list, state);
        c.appendChild(head);
        c.appendChild(goal);
        c.appendChild(nums);
        c.appendChild(list);
    },

    showLevelUp(levelId) {
        const b = this.el.banner;
        if (!b) return;
        const lv = Progress.LEVELS[levelId - 1];
        b.textContent = 'Level up! Level ' + lv.id + ', ' + lv.name + ', is open.';
        b.hidden = false;
        b.classList.remove('levelup-show');
        void b.offsetWidth;
        b.classList.add('levelup-show');
        clearTimeout(this._bannerTimer);
        this._bannerTimer = setTimeout(() => {
            b.hidden = true;
            b.classList.remove('levelup-show');
        }, 6000);
    },

    /** Fill a Why card container from an evaluation. Hidden for non-close calls. */
    renderWhy(container, ev) {
        if (!container) return;
        container.innerHTML = '';
        if (!ev || !ev.card) {
            container.hidden = true;
            return;
        }
        const title = document.createElement('div');
        title.className = 'why-title';
        title.textContent = 'Close call: why?';
        const why = document.createElement('p');
        why.className = 'why-text';
        why.textContent = ev.card.why;
        container.appendChild(title);
        container.appendChild(why);
        if (ev.card.other) {
            const label = document.createElement('div');
            label.className = 'why-title why-label';
            label.textContent = 'When the other play wins';
            const other = document.createElement('p');
            other.className = 'why-text';
            other.textContent = ev.card.other;
            container.appendChild(label);
            container.appendChild(other);
        }
        container.hidden = false;
    },

    /** Inline two-step confirm for resetting progress. */
    showResetConfirm(show) {
        if (this.el.resetConfirm) this.el.resetConfirm.hidden = !show;
        if (this.el.resetBtn) this.el.resetBtn.hidden = show;
    },
};

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { ProgressUI };
}
