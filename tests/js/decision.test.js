import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { Card, Shoe } from '../../static/js/card.js';
import { Game, GameState } from '../../static/js/game.js';
import { Progress } from '../../static/js/progress.js';
import { Explain } from '../../static/js/explain.js';
import { Decision } from '../../static/js/decision.js';

function riggedShoe(cards) {
    const shoe = new Shoe(1);
    const queue = [...cards];
    shoe.deal = () => queue.shift();
    shoe.needsShuffle = () => false;
    shoe.remaining = () => queue.length;
    return shoe;
}

const c = (rank) => new Card(rank, '♠');

/** Deal order is player, dealer, player, dealer, then draws. */
function dealt(player, dealerUp, dealerHole, draws, bet, bankroll) {
    const game = new Game(riggedShoe([c(player[0]), c(dealerUp), c(player[1]), c(dealerHole), ...draws.map(c)]));
    if (bankroll !== undefined) game.bankroll = bankroll;
    game.placeBet(bet || 10);
    game.deal();
    return game;
}

/** The same steps app.js takes: sync a decision, judge on the action, record progress. */
function session(game) {
    const decision = Decision.create();
    let progress = Progress.fresh();
    const log = [];
    function sync() {
        if (game.state === GameState.PLAYER_TURN && game.playerHand && game.dealerUpcard()) decision.begin();
        else decision.close();
    }
    function act(code) {
        const judged = decision.judge(game, code);
        if (!judged) return null;
        const r = Progress.recordDecision(progress, judged.ev.key, judged.ev.status, { hint: judged.hint });
        progress = r.state;
        log.push({ code, status: judged.ev.status, hint: judged.hint, key: judged.ev.key });
        return { judged, info: r.info };
    }
    return { decision, sync, act, log, get progress() { return progress; } };
}

describe('Decision tracker', () => {
    it('judges nothing until a decision is open', () => {
        const game = dealt(['10', '6'], '10', '7', []);
        const d = Decision.create();
        expect(d.isOpen()).toBe(false);
        expect(d.judge(game, 'H')).toBeNull();
        expect(d.revealHint()).toBe(false);
    });

    it('judges the action once, then closes', () => {
        const game = dealt(['10', '6'], '10', '7', []);
        const d = Decision.create();
        d.begin();
        expect(d.judge(game, 'H').ev.status).toBe('also');
        expect(d.isOpen()).toBe(false);
        expect(d.judge(game, 'H')).toBeNull();
    });

    it('begin() is idempotent: a second begin keeps the hint flag', () => {
        const game = dealt(['10', '6'], '10', '7', []);
        const d = Decision.create();
        d.begin();
        expect(d.revealHint()).toBe(true);
        d.begin(); // a redraw, an insurance step, a second sync
        d.begin();
        expect(d.hintShown()).toBe(true);
        expect(d.judge(game, 'R').hint).toBe(true);
    });

    it('a new decision starts without a hint', () => {
        const game = dealt(['10', '6'], '10', '7', []);
        const d = Decision.create();
        d.begin();
        d.revealHint();
        d.judge(game, 'H');
        d.begin();
        expect(d.hintShown()).toBe(false);
        expect(d.judge(game, 'H').hint).toBe(false);
    });

    it('close() drops the hint', () => {
        const d = Decision.create();
        d.begin();
        d.revealHint();
        d.close();
        d.begin();
        expect(d.hintShown()).toBe(false);
    });
});

describe('hint flag and mastery credit', () => {
    it('Coach then the right move earns no credit and restarts the spot', () => {
        const game = dealt(['10', '6'], '10', '7', []);
        const s = session(game);
        s.sync();
        s.decision.revealHint();
        s.sync(); // a redraw between the Coach click and the action
        s.sync();
        const r = s.act('R');
        expect(r.judged.hint).toBe(true);
        expect(r.info.hint).toBe(true);
        expect(s.progress.cells['hard:16:10'].s).toBe(0);
        expect(Progress.isMastered(s.progress, 'hard:16:10')).toBe(false);
    });

    it('the same move without Coach counts', () => {
        const game = dealt(['10', '6'], '10', '7', []);
        const s = session(game);
        s.sync();
        s.act('R');
        expect(s.progress.cells['hard:16:10'].s).toBe(1);
    });

    it('Coach on one hand does not carry over to the next decision', () => {
        // 5,2 vs 10 hits to 5,2,6 = 13, then plays on.
        const game = dealt(['5', '2'], '10', '7', ['6', '2']);
        const s = session(game);
        s.sync();
        s.decision.revealHint();
        s.act('H');
        game.hit();
        s.sync();
        const second = s.act('H');
        expect(second.judged.hint).toBe(false);
    });

    it('the Coach does nothing when no decision is open', () => {
        const game = dealt(['10', '10'], 'A', '7', [], 10);
        expect(game.state).toBe(GameState.INSURANCE);
        const s = session(game);
        s.sync();
        expect(s.decision.revealHint()).toBe(false);
    });
});

describe('only player actions are scored', () => {
    it('a bust, a double and the dealer playing out never score a decision', () => {
        // 10,6 hits and busts on a 10.
        const game = dealt(['10', '6'], '10', '7', ['10']);
        const s = session(game);
        s.sync();
        s.act('H');
        game.hit();
        s.sync();
        expect(game.state).toBe(GameState.RESOLUTION);
        expect(s.decision.isOpen()).toBe(false);
        expect(s.act('S')).toBeNull();
        expect(s.log).toHaveLength(1);
    });

    it('split Aces end the hand by themselves and are not scored', () => {
        const game = dealt(['A', 'A'], '6', '10', ['9', '9', '5']);
        const s = session(game);
        s.sync();
        s.act('P');
        game.split();
        s.sync();
        // The game plays split Aces out on its own: there is no decision to score.
        if (game.state !== GameState.PLAYER_TURN) {
            expect(s.act('S')).toBeNull();
        }
        expect(s.log).toHaveLength(1);
        expect(s.log[0].code).toBe('P');
    });

    it('a double is scored once, as D', () => {
        const game = dealt(['5', '6'], '6', '10', ['10', '5']);
        const s = session(game);
        s.sync();
        s.act('D');
        game.double();
        s.sync();
        expect(s.act('S')).toBeNull();
        expect(s.log).toEqual([{ code: 'D', status: 'best', hint: false, key: 'hard:11:4-6' }]);
    });

    it('Stand is scored once and the dealer playing afterwards is not', () => {
        const game = dealt(['10', '8'], '6', '10', ['5']);
        const s = session(game);
        s.sync();
        s.act('S');
        game.stand();
        s.sync();
        expect(s.act('S')).toBeNull();
        expect(s.log).toHaveLength(1);
    });
});

describe('what the player may do', () => {
    it('contextFor: two cards, enough chips', () => {
        const game = dealt(['10', '6'], '10', '7', []);
        expect(Explain.contextFor(game)).toEqual({ canDouble: true, doubleBlock: null, canSurrender: true });
    });

    it('contextFor: not enough chips blocks doubling with a chips reason', () => {
        const game = dealt(['5', '6'], '6', '10', [], 10, 15);
        // bankroll after the bet is 5, less than the bet of 10
        const ctx = Explain.contextFor(game);
        expect(ctx.canDouble).toBe(false);
        expect(ctx.doubleBlock).toBe('chips');
        expect(ctx.canSurrender).toBe(true);
    });

    it('contextFor: after a hit there is no double and no surrender', () => {
        const game = dealt(['2', '3'], '6', '10', ['2', '2']);
        game.hit();
        const ctx = Explain.contextFor(game);
        expect(ctx.canDouble).toBe(false);
        expect(ctx.doubleBlock).toBe('cards');
        expect(ctx.canSurrender).toBe(false);
    });

    it('contextFor: no surrender after a split', () => {
        const game = dealt(['8', '8'], '6', '10', ['2', '3', '4']);
        game.split();
        expect(Explain.contextFor(game).canSurrender).toBe(false);
    });

    it('with no chips to double, the judge gives the chips reason and scores the fallback', () => {
        const game = dealt(['5', '6'], '6', '10', [], 10, 15);
        const s = session(game);
        s.sync();
        const r = s.act('H');
        expect(r.judged.ev.because).toMatch(/enough chips/);
        expect(r.judged.ev.status).toBe('best');
    });

    it('Surrender is judged and recorded as R', () => {
        const game = dealt(['10', '6'], '10', '7', []);
        const s = session(game);
        s.sync();
        s.act('R');
        expect(s.log[0]).toMatchObject({ code: 'R', status: 'best' });
    });

    it('Surrender on a hand that should not surrender is wrong, and says what was best', () => {
        const game = dealt(['10', '4'], '10', '7', []);
        const s = session(game);
        s.sync();
        const r = s.act('R');
        expect(r.judged.ev.status).toBe('wrong');
        expect(r.judged.ev.bestName).toBe('Hit');
    });
});

describe('app wiring (source checks)', () => {
    const root = path.resolve(__dirname, '../../static');
    const app = fs.readFileSync(path.join(root, 'js/app.js'), 'utf8');
    const ui = fs.readFileSync(path.join(root, 'js/ui.js'), 'utf8');
    const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

    /** The text of one button handler in app.js. */
    function handler(id) {
        const start = app.indexOf("getElementById('" + id + "').addEventListener");
        expect(start, id).toBeGreaterThan(-1);
        const next = app.indexOf("getElementById('", start + 10);
        return app.slice(start, next === -1 ? app.length : next);
    }

    it('app.js has one source of truth for the decision: no leftover flags', () => {
        for (const old of ['currentOptimal', 'hintRevealed', 'feedbackShown', 'computeOptimal']) {
            expect(app, old).not.toContain(old);
        }
        expect(app).toContain('Decision.create()');
    });

    it('every recordAction call sits in the handler of its own button', () => {
        const expected = {
            'hit-btn': "recordAction('H')",
            'double-btn': "recordAction('D')",
            'split-btn': "recordAction('P')",
            'surrender-btn': "recordAction('R')",
        };
        for (const [id, call] of Object.entries(expected)) expect(handler(id), id).toContain(call);
        expect(handler('stand-btn')).toContain('handleStandOrAdvance');
    });

    it('recordAction is called only from button handlers and the stand helper', () => {
        const calls = app.match(/recordAction\('[A-Z]'\)/g) || [];
        expect(calls.sort()).toEqual(["recordAction('D')", "recordAction('H')", "recordAction('P')", "recordAction('R')", "recordAction('S')", "recordAction('S')"]);
        const standHelper = app.slice(app.indexOf('async function handleStandOrAdvance'), app.indexOf("document.addEventListener('DOMContentLoaded'"));
        expect((standHelper.match(/recordAction\('S'\)/g) || []).length).toBe(2);
        // handleStandOrAdvance is called from the Stand button only
        const uses = app.match(/handleStandOrAdvance\(\)/g) || [];
        expect(uses).toHaveLength(2); // the definition and the Stand button
        expect(handler('stand-btn')).toContain('await handleStandOrAdvance()');
    });

    it('the Coach button goes through the decision tracker', () => {
        expect(handler('hint-btn')).toContain('decision.revealHint()');
    });

    it('a new deal and a new hand close the open decision', () => {
        expect(handler('deal-btn')).toContain('decision.close()');
        expect(handler('new-hand-btn')).toContain('decision.close()');
    });

    it('the action buttons and the Coach share one context with the judge', () => {
        expect(ui).toContain('Explain.contextFor(game)');
        expect(ui).not.toMatch(/game\.bankroll >= game\.bet \* 2/);
        expect(app).not.toMatch(/game\.bankroll >= game\.bet \* 2/);
    });

    it('the Coach reads the Illustrious 18 through getDeviation and never prints dev.desc alone', () => {
        expect(ui).toContain('Strategy.getDeviation(hand, upcard, tc');
        expect(ui).toContain('Count play: ');
    });

    it('index.html loads every script, with each one after what it needs', () => {
        const order = [...html.matchAll(/<script src="js\/([\w-]+\.js)"/g)].map((m) => m[1]);
        const files = fs.readdirSync(path.join(root, 'js')).filter((f) => f.endsWith('.js'));
        for (const f of files) expect(order, f).toContain(f);
        const before = (a, b) => expect(order.indexOf(a), a + ' before ' + b).toBeLessThan(order.indexOf(b));
        before('strategy.js', 'closecalls.js');
        before('closecalls.js', 'explain.js');
        before('progress.js', 'explain.js');
        before('explain.js', 'decision.js');
        before('explain.js', 'drill.js');
        before('decision.js', 'app.js');
        before('progress.js', 'ui.js');
        before('ui.js', 'app.js');
    });
});
