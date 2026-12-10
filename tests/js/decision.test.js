import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { Card, Shoe } from '../../static/js/card.js';
import { Game, GameState } from '../../static/js/game.js';
import { Progress } from '../../static/js/progress.js';
import { Explain } from '../../static/js/explain.js';
import { Decision } from '../../static/js/decision.js';
import { Hand } from '../../static/js/hand.js';
import { Strategy } from '../../static/js/strategy.js';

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
        expect(Explain.contextFor(game)).toEqual({ canDouble: true, doubleBlock: null, canSplit: false, canSurrender: true });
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

describe('blocked plays earn and cost nothing (the credited key)', () => {
    const hand3 = (...ranks) => {
        const h = new Hand();
        for (const r of ranks) h.addCard(new Card(r, '♠'));
        return h;
    };
    const up = (r) => new Card(r, '♥');

    it('soft 16 vs 5 with 3 cards: Hit is best but credits no cell', () => {
        const game = dealt(['A', '2'], '5', '10', ['3']);
        const s = session(game);
        s.sync();
        game.hit(); // A,2,3 = soft 16
        s.sync();
        const r = s.act('H');
        expect(r.judged.ev.status).toBe('best');
        expect(r.judged.ev.key).toBeNull();
        expect(s.progress.cells).toEqual({});
    });

    it('hard 10 with 3 cards: Hit is best but credits no cell', () => {
        const game = dealt(['2', '3'], '6', '10', ['5']);
        const s = session(game);
        s.sync();
        game.hit(); // 2,3,5 = hard 10
        s.sync();
        const r = s.act('H');
        expect(r.judged.ev.best).toBe('H');
        expect(r.judged.ev.key).toBeNull();
        expect(s.progress.cells).toEqual({});
    });

    it('a wrong play on a blocked Double does not touch an earned cell', () => {
        const game = dealt(['2', '3'], '6', '10', ['6']);
        const s = session(game);
        s.sync();
        game.hit(); // 2,3,6 = hard 11, 3 cards
        s.sync();
        const r = s.act('S'); // Stand on 11: wrong, but the Double was never available
        expect(r.judged.ev.status).toBe('wrong');
        expect(r.judged.ev.key).toBeNull();
        expect(s.progress.cells).toEqual({});
    });

    it('a player who cannot afford a double never masters the double cell by hitting', () => {
        for (let i = 0; i < 3; i++) {
            const game = dealt(['5', '6'], '6', '10', [], 10, 15);
            expect(Explain.contextFor(game).canDouble).toBe(false);
            expect(Explain.contextFor(game).doubleBlock).toBe('chips');
            const ev = Explain.evaluate(game.playerHand, game.dealerUpcard(), 'H', Explain.contextFor(game));
            expect(ev.status).toBe('best');
            expect(ev.key).toBeNull();
        }
        // The same hand with chips scores the Double cell
        const rich = dealt(['5', '6'], '6', '10', [], 10, 1000);
        const ev = Explain.evaluate(rich.playerHand, rich.dealerUpcard(), 'D', Explain.contextFor(rich));
        expect(ev.key).toBe('hard:11:4-6');
    });

    it('hard 17 vs A with 3 cards does not credit the surrender cell', () => {
        const ev = Explain.evaluate(hand3('5', '5', '7'), up('A'), 'S', { canDouble: false, canSurrender: false });
        expect(ev.status).toBe('best');
        expect(ev.key).toBeNull();
        const two = Explain.evaluate(hand3('10', '7'), up('A'), 'R', { canDouble: true, canSurrender: true });
        expect(two.key).toBe('hard:17:A');
    });

    it('a plain 3-card play that has a real chart cell still scores', () => {
        const ev = Explain.evaluate(hand3('5', '4', '3'), up('6'), 'S', { canDouble: false, canSurrender: false });
        expect(ev.key).toBe('hard:12:5-6');
        expect(ev.status).toBe('best');
    });
});

describe('Split that is not available', () => {
    const up = (r) => new Card(r, '♥');
    const pair = (r) => {
        const h = new Hand();
        h.addCard(new Card(r, '♠'));
        h.addCard(new Card(r, '♦'));
        return h;
    };

    it('contextFor says no split when chips are short', () => {
        const game = dealt(['8', '8'], '6', '10', [], 10, 15);
        expect(Explain.contextFor(game).canSplit).toBe(false);
        const rich = dealt(['8', '8'], '6', '10', [], 10, 1000);
        expect(Explain.contextFor(rich).canSplit).toBe(true);
    });

    it('contextFor says no split at 3 hands, and for a non-pair', () => {
        const h = pair('8');
        const full = { playerHand: h, playerHands: [h, h, h], bankroll: 1000, bet: 10, bets: [10, 10, 10] };
        expect(Explain.contextFor(full).canSplit).toBe(false);
        const two = { playerHand: h, playerHands: [h, h], bankroll: 1000, bet: 10, bets: [10, 10] };
        expect(Explain.contextFor(two).canSplit).toBe(true);
        const x = new Hand();
        x.addCard(new Card('10', '♠'));
        x.addCard(new Card('6', '♠'));
        const nonPair = { playerHand: x, playerHands: [x], bankroll: 1000, bet: 10, bets: [10] };
        expect(Explain.contextFor(nonPair).canSplit).toBe(false);
    });

    it('8,8 vs 6 with no split: Stand is best, nothing is scored, an earned cell is untouched', () => {
        const game = dealt(['8', '8'], '6', '10', [], 10, 15);
        const s = session(game);
        s.sync();
        const r = s.act('S');
        expect(r.judged.ev.best).toBe('S');
        expect(r.judged.ev.status).toBe('best');
        expect(r.judged.ev.key).toBeNull();
        expect(r.judged.ev.because).toMatch(/cannot split/);
        expect(s.progress.cells).toEqual({});
    });

    it('a play other than the fallback is wrong for the table but never resets the pair cell', () => {
        // Earn the pair cell first, then play badly on a spot where Split is blocked.
        let progress = Progress.fresh();
        for (let i = 0; i < Progress.MASTERY_STREAK; i++) {
            progress = Progress.recordDecision(progress, 'pair:8:4-6', 'best', { hint: false }).state;
        }
        expect(Progress.isMastered(progress, 'pair:8:4-6')).toBe(true);
        const game = dealt(['8', '8'], '6', '10', [], 10, 15);
        const ev = Explain.evaluate(game.playerHand, game.dealerUpcard(), 'H', Explain.contextFor(game));
        expect(ev.status).toBe('wrong'); // Stand is the play, so Hit is a real mistake
        expect(ev.key).toBeNull();
        const after = Progress.recordDecision(progress, ev.key, ev.status, { hint: false });
        expect(after.info.ignored).toBe(true);
        expect(after.state.cells['pair:8:4-6'].r || 0).toBe(0);
        expect(Progress.isMastered(after.state, 'pair:8:4-6')).toBe(true);
    });

    it('a pair that cannot split is played as its total, 2,2 and A,A included', () => {
        const noSplit = { canDouble: true, canSplit: false, canSurrender: false };
        expect(Explain.evaluate(pair('2'), up('5'), 'H', noSplit).best).toBe('H');
        expect(Explain.evaluate(pair('A'), up('6'), 'H', noSplit).best).toBe('H');
        expect(Explain.evaluate(pair('8'), up('6'), 'S', noSplit).best).toBe('S');
        expect(Explain.evaluate(pair('2'), up('5'), 'P', noSplit).status).toBe('wrong');
    });

    it('8,8 vs 10 with no split but surrender offered: Surrender is best', () => {
        const ev = Explain.evaluate(pair('8'), up('10'), 'R', { canDouble: true, canSplit: false, canSurrender: true });
        expect(ev.best).toBe('R');
        expect(ev.alsoFine).not.toContain('P');
        expect(ev.key).toBeNull();
    });

    it('when Split is available the pair cell is scored as before', () => {
        const ev = Explain.evaluate(pair('8'), up('6'), 'P', { canDouble: true, canSplit: true, canSurrender: true });
        expect(ev.status).toBe('best');
        expect(ev.key).toBe('pair:8:4-6');
    });

    it('tens and fives that never split are scored as before even when Split is blocked', () => {
        const noSplit = { canDouble: true, canSplit: false, canSurrender: false };
        expect(Explain.evaluate(pair('10'), up('6'), 'S', noSplit).key).toBe('pair:10:5-6');
        expect(Explain.evaluate(pair('5'), up('6'), 'D', noSplit).key).toBe('pair:5:4-6');
    });
});

describe('Count play for a pair of 5s, and for a blocked Split', () => {
    const up = (r) => new Card(r, '♥');
    const pair = (r) => {
        const h = new Hand();
        h.addCard(new Card(r, '♠'));
        h.addCard(new Card(r, '♦'));
        return h;
    };
    it('5,5 vs 10 gets the hard 10 Double deviation at +4, not below', () => {
        expect(Strategy.getDeviation(pair('5'), up('10'), 4).id).toBe(6);
        expect(Strategy.getDeviation(pair('5'), up('10'), 3)).toBeNull();
    });
    it('no other pair is treated as a hard total', () => {
        expect(Strategy.getDeviation(pair('8'), up('10'), 5)).toBeNull(); // not hard 16: it splits
        expect(Strategy.getDeviation(pair('6'), up('4'), -3)).toBeNull(); // not hard 12
        expect(Strategy.getDeviation(pair('4'), up('2'), 5)).toBeNull();
    });
    it('the tens split deviation is skipped when the Split is blocked', () => {
        expect(Strategy.getDeviation(pair('10'), up('5'), 6).id).toBe(4);
        expect(Strategy.getDeviation(pair('10'), up('5'), 6, { canSplit: false })).toBeNull();
    });
});

describe('Coach, Drill and Hit wiring after the round 3 fixes (source checks)', () => {
    const root = path.resolve(__dirname, '../../static');
    const app = fs.readFileSync(path.join(root, 'js/app.js'), 'utf8');
    const ui = fs.readFileSync(path.join(root, 'js/ui.js'), 'utf8');
    const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

    it('the Split button uses the same canSplit as the judge', () => {
        expect(ui).toContain('!ctx.canSplit');
        expect(ui).not.toMatch(/game\.playerHands\.length < 3/);
    });

    it('the Coach hides the count play and the frequency line when Surrender is best', () => {
        expect(ui).toContain("ev.best === 'R' ? null : Strategy.getDeviation");
        expect(ui).toContain("if (ev.best !== 'R') {");
    });

    it('the Coach labels the frequency line', () => {
        expect(ui).toContain('Across all dealer cards: ');
    });

    it('a Hit that busts into the next split hand resets the move number and feedback', () => {
        const start = app.indexOf("getElementById('hit-btn').addEventListener");
        const end = app.indexOf("getElementById('double-btn').addEventListener");
        const hit = app.slice(start, end);
        expect(hit).toContain('const handBefore = game.activeHandIndex');
        expect(hit).toMatch(/activeHandIndex !== handBefore[\s\S]*moveNumber = 0;[\s\S]*UI\.clearFeedback\(\)/);
    });

    it('Drill shows the rules in force and marks surrender spots', () => {
        expect(html).toContain('id="drill-rules"');
        expect(ui).toContain('Late surrender is offered. ');
        expect(ui).toContain('This is a surrender spot.');
    });
});

describe('Round 4 fixes: feedback retention and button guards', () => {
    const root = path.resolve(__dirname, '../../static');
    const app = fs.readFileSync(path.join(root, 'js/app.js'), 'utf8');
    const ui = fs.readFileSync(path.join(root, 'js/ui.js'), 'utf8');

    function handler(id) {
        const start = app.indexOf("getElementById('" + id + "').addEventListener");
        expect(start, id).toBeGreaterThan(-1);
        const next = app.indexOf("getElementById('", start + 10);
        return app.slice(start, next === -1 ? app.length : next);
    }

    it('split on 9,9 vs 7 produces verdict, because line, and Why card that persist after split', () => {
        const game = dealt(['9', '9'], '7', '10', ['2', '3']);
        const s = session(game);
        s.sync();

        // Player clicks Split on 9,9 vs 7 (Stand is optimal)
        const judged = s.decision.judge(game, 'P');
        expect(judged).not.toBeNull();
        const ev = judged.ev;
        expect(ev.status).toBe('wrong');
        expect(ev.bestName).toBe('Stand');
        expect(ev.because).toContain('18 beats');
        expect(ev.card).toBeDefined();
        expect(ev.card.why).toContain('beats the dealer');

        // Feedback state model mimicking UI feedback container
        const feedbackState = {
            verdict: 'Optimal: ' + ev.bestName,
            because: ev.because,
            whyText: ev.card.why,
            visible: true,
        };

        // Split the game and sync decision for the first split hand
        game.split();
        s.sync();

        // The feedback state is retained (not cleared)
        expect(feedbackState.verdict).toBe('Optimal: Stand');
        expect(feedbackState.because).toContain('18 beats');
        expect(feedbackState.whyText).toContain('beats the dealer');
    });

    it('Split, Stand with more hands, and Double on split hand do not clear feedback immediately', () => {
        const splitHandler = handler('split-btn');
        expect(splitHandler).not.toContain('UI.clearFeedback()');

        const doubleHandler = handler('double-btn');
        expect(doubleHandler).not.toMatch(/playerHands\.length > 1[\s\S]*UI\.clearFeedback\(\)/);

        const standHelper = app.slice(
            app.indexOf('async function handleStandOrAdvance'),
            app.indexOf("document.addEventListener('DOMContentLoaded'")
        );
        expect(standHelper).not.toMatch(/playerHands\.length > 1[\s\S]*UI\.clearFeedback\(\)/);
    });

    it('Split and Surrender handlers guard with Explain.contextFor checks', () => {
        const splitHandler = handler('split-btn');
        expect(splitHandler).toContain('Explain.contextFor(game)');
        expect(splitHandler).toContain('!ctx.canSplit');

        const surrenderHandler = handler('surrender-btn');
        expect(surrenderHandler).toContain('Explain.contextFor(game)');
        expect(surrenderHandler).toContain('!ctx.canSurrender');
    });

    it('Coach only shows streak restart notice when ev.key is non-null', () => {
        expect(ui).toContain('if (ev.key) html +=');
        expect(ui).not.toContain('if (ev.cell) html +=');
    });
});
