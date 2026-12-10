/**
 * Entry point — wires up events between Game, Strategy, Counting, and UI.
 */

(function () {
    const shoe = new Shoe();
    const game = new Game(shoe);
    const tracker = new AccuracyTracker();
    const counter = new CardCounter(shoe.numDecks);
    const drill = new DrillMode();

    let progress = Progress.fresh();
    let drillAnswered = false;

    function storage() {
        try {
            return window.localStorage;
        } catch (e) {
            return null; // blocked (private mode, disabled cookies)
        }
    }

    /** Apply one decision to the learning progress, save it, redraw. */
    function applyProgress(key, status, hint) {
        if (!key) return { ignored: true };
        const r = Progress.recordDecision(progress, key, status, { hint });
        progress = r.state;
        Progress.save(storage(), progress);
        ProgressUI.render(progress);
        if (r.info.levelUp) ProgressUI.showLevelUp(r.info.levelUp);
        return r.info;
    }

    // One open decision at a time. It owns the "hint shown" flag, so a redraw
    // cannot clear it and a player action is judged once.
    const decision = Decision.create();
    let countedCardCount = 0;
    let actionLocked = false;
    let moveNumber = 0;

    // Count quiz tracking
    let handsSinceQuiz = 0;
    let nextQuizAt = randomBetween(5, 8);

    function randomBetween(min, max) {
        return min + Math.floor(Math.random() * (max - min + 1));
    }

    function countNewCards() {
        const visible = [];

        // Count all player hands (supports split)
        for (const hand of game.playerHands) {
            for (const card of hand.cards) {
                visible.push(card);
            }
        }

        if (game.dealerHand) {
            visible.push(game.dealerHand.cards[0]);
            if (game.state !== GameState.PLAYER_TURN && game.state !== GameState.DEALING && game.state !== GameState.INSURANCE) {
                if (game.dealerHand.cards.length >= 2) {
                    visible.push(game.dealerHand.cards[1]);
                }
            }
            for (let i = 2; i < game.dealerHand.cards.length; i++) {
                visible.push(game.dealerHand.cards[i]);
            }
        }

        while (countedCardCount < visible.length) {
            counter.addCard(visible[countedCardCount]);
            countedCardCount++;
        }
    }

    /** Open a decision when the player has a spot to play, otherwise close it. */
    function syncDecision() {
        if (game.state === GameState.PLAYER_TURN && game.playerHand && game.dealerUpcard()) {
            decision.begin(); // does nothing when one is already open
        } else {
            decision.close();
        }
    }

    /**
     * Judge and record a player action. Only the action buttons call this, so
     * the game moving on by itself (a bust, split Aces, the dealer playing)
     * is never scored.
     */
    function recordAction(actionCode) {
        const hand = game.playerHand;
        const upcard = game.dealerUpcard();
        const judged = decision.judge(game, actionCode);
        if (!judged) return;
        const ev = judged.ev;
        moveNumber++;
        const type = Strategy.handType(hand);
        const prefix = moveNumber > 1 ? 'Move ' + moveNumber + ': ' : '';

        // "Also fine" close-call plays count as correct for accuracy
        tracker.record(type, ev.status !== 'wrong');

        // Track misplays for session summary
        if (ev.status === 'wrong') {
            const handStr = hand.cards.map(c => c.toString()).join(', ');
            tracker.recordMisplay(handStr, upcard.toString(), Explain.ACTION_NAMES[actionCode], ev.bestName, type);
        }

        // Progress updates silently in Play mode: no hint unless the player asked
        const info = applyProgress(ev.key, ev.status, judged.hint);

        UI.showFeedback(ev, info, prefix);
        UI.updateAccuracy(tracker);
    }

    function updateAll() {
        UI.update(game);
        UI.updateAccuracy(tracker);
    }


    function checkCountQuiz() {
        handsSinceQuiz++;
        if (handsSinceQuiz >= nextQuizAt) {
            handsSinceQuiz = 0;
            nextQuizAt = randomBetween(5, 8);
            UI.showCountQuiz(counter);
        }
    }

    /** Handle standing with split support (dealer animation) */
    async function handleStandOrAdvance() {
        if (game.playerHands.length > 1) {
            // Split: stand on current hand, check if more hands
            recordAction('S');
            const prevState = game.state;
            game.stand();
            countNewCards();
            syncDecision();

            if (game.state === GameState.PLAYER_TURN) {
                // More hands to play
                moveNumber = 0;
                updateAll();
                actionLocked = false;
            } else {
                // All hands done, dealer plays
                UI._hideSectionInstant(UI.elements.actionButtons);
                UI._animatingDealer = true;
                await UI.revealHoleCard(game);
                await UI.dealerHitsAnimated(game);
                UI._animatingDealer = false;
                updateAll();
                actionLocked = false;
                checkCountQuiz();
            }
        } else {
            // Single hand: normal stand
            recordAction('S');
            game.stand();

            UI._hideSectionInstant(UI.elements.actionButtons);

            countNewCards();
            syncDecision();

            UI._animatingDealer = true;
            await UI.revealHoleCard(game);
            await UI.dealerHitsAnimated(game);
            UI._animatingDealer = false;

            updateAll();
            actionLocked = false;
            checkCountQuiz();
        }
    }

    document.addEventListener('DOMContentLoaded', () => {
        UI.init();
        ProgressUI.init();
        progress = Progress.load(storage());
        ProgressUI.render(progress);
        updateAll();

        // Progress chart + reset
        document.getElementById('chart-toggle-btn').addEventListener('click', () => {
            ProgressUI.toggleChart(progress);
        });
        document.getElementById('reset-progress-btn').addEventListener('click', () => {
            ProgressUI.showResetConfirm(true);
            document.getElementById('reset-progress-no').focus();
        });
        document.getElementById('reset-progress-no').addEventListener('click', () => {
            ProgressUI.showResetConfirm(false);
            document.getElementById('reset-progress-btn').focus();
        });
        document.getElementById('reset-progress-yes').addEventListener('click', () => {
            progress = Progress.fresh();
            Progress.clear(storage());
            ProgressUI.showResetConfirm(false);
            ProgressUI.render(progress);
            document.getElementById('reset-progress-btn').focus();
        });

        // Count display toggle
        document.getElementById('count-display').addEventListener('click', () => {
            if (UI.isCountRevealed()) {
                UI.hideCount();
            } else {
                UI.showCount(counter);
            }
        });

        // Bet buttons — additive
        document.querySelectorAll('.bet-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                if (actionLocked) return;
                const amount = parseInt(btn.dataset.amount, 10);
                game.placeBet(amount);
                updateAll();
            });
        });

        // Clear bet
        document.getElementById('clear-bet-btn').addEventListener('click', () => {
            if (actionLocked) return;
            game.clearBet();
            updateAll();
        });

        // Reset bankroll
        document.getElementById('reset-bankroll-btn').addEventListener('click', () => {
            if (actionLocked) return;
            game.bankroll = 1000;
            game.clearBet();
            tracker.reset();
            updateAll();
        });

        // Deal
        document.getElementById('deal-btn').addEventListener('click', async () => {
            if (actionLocked) return;

            if (shoe.needsShuffle()) {
                counter.reset();
                handsSinceQuiz = 0;
            }

            if (game.bet <= 0) {
                game.placeBet(10);
            }

            if (game.bet <= 0) return;
            game.deal();
            if (game.state === GameState.BETTING) return;

            actionLocked = true;
            const isBlackjack = game.state === GameState.RESOLUTION;
            const isInsurance = game.state === GameState.INSURANCE;

            countedCardCount = 0;
            countNewCards();
            UI.hideCount();
            decision.close();

            moveNumber = 0;
            UI.clearFeedback();
            UI.clearHint();
            UI.hideSessionSummary();

            // Temporarily hide result so it doesn't show during animation
            const savedState = game.state;
            const savedResult = game.result;
            if (isBlackjack) {
                game.state = GameState.DEALING;
                game.result = null;
            } else if (isInsurance) {
                game.state = GameState.DEALING;
            }

            UI.update(game);
            await UI.dealAnimated(game);

            // Restore state after animation
            game.state = savedState;
            game.result = savedResult;

            if (isBlackjack) {
                // Reveal dealer hole card for blackjack
                UI._animatingDealer = true;
                await UI.revealHoleCard(game);
                UI._animatingDealer = false;
            }

            syncDecision();
            UI.update(game);
            actionLocked = false;
        });

        // Insurance accept
        document.getElementById('insurance-accept-btn').addEventListener('click', async () => {
            if (game.state !== GameState.INSURANCE || actionLocked) return;
            actionLocked = true;

            game.takeInsurance();
            UI.hideInsurancePrompt();

            if (game.state === GameState.RESOLUTION) {
                // Dealer had blackjack
                countNewCards();
                UI._animatingDealer = true;
                await UI.revealHoleCard(game);
                UI._animatingDealer = false;
                updateAll();
                actionLocked = false;
                checkCountQuiz();
            } else {
                syncDecision();
                updateAll();
                actionLocked = false;
            }
        });

        // Insurance decline
        document.getElementById('insurance-decline-btn').addEventListener('click', async () => {
            if (game.state !== GameState.INSURANCE || actionLocked) return;
            actionLocked = true;

            game.declineInsurance();
            UI.hideInsurancePrompt();

            if (game.state === GameState.RESOLUTION) {
                // Dealer had blackjack
                countNewCards();
                UI._animatingDealer = true;
                await UI.revealHoleCard(game);
                UI._animatingDealer = false;
                updateAll();
                actionLocked = false;
                checkCountQuiz();
            } else {
                syncDecision();
                updateAll();
                actionLocked = false;
            }
        });

        // Coach button — show full contextual advice (toggleable)
        document.getElementById('hint-btn').addEventListener('click', () => {
            // A hint on an open decision means it earns no mastery credit
            if (decision.revealHint()) {
                UI.showCoach(game, counter);
            }
        });

        // Hit
        document.getElementById('hit-btn').addEventListener('click', () => {
            if (game.state !== GameState.PLAYER_TURN || actionLocked) return;
            recordAction('H');
            const handBefore = game.activeHandIndex;
            game.hit();
            countNewCards();

            if (game.playerHands.length > 1) {
                // Split hand: update the split display
                updateAll();

                if (game.state === GameState.PLAYER_TURN) {
                    if (game.activeHandIndex !== handBefore) {
                        // A bust moved play to the next split hand: the next
                        // decision counts from move 1. The verdict just shown
                        // stays visible until that decision is made.
                        moveNumber = 0;
                    }
                    syncDecision();
                } else if (game.state === GameState.DEALER_TURN || game.state === GameState.RESOLUTION) {
                    // All hands resolved
                    checkCountQuiz();
                }
            } else {
                const newCard = game.playerHand.cards[game.playerHand.cards.length - 1];
                UI.addCardAnimated(UI.elements.playerCards, newCard, false);

                const score = game.playerHand.score();
                const soft = game.playerHand.isSoft() ? ' (soft)' : '';
                UI.elements.playerScore.textContent = score + soft;
                UI._triggerScoreBounce(UI.elements.playerScore.closest('.score'));

                // Disable double/split/surrender after hit
                if (UI.elements.doubleBtn) UI.elements.doubleBtn.disabled = true;
                if (UI.elements.splitBtn) UI.elements.splitBtn.disabled = true;
                if (UI.elements.surrenderBtn) UI.elements.surrenderBtn.disabled = true;

                syncDecision();

                if (game.state === GameState.RESOLUTION) {
                    UI.update(game);
                    checkCountQuiz();
                }
            }
        });

        // Double — double bet, one card, auto-stand
        document.getElementById('double-btn').addEventListener('click', async () => {
            if (game.state !== GameState.PLAYER_TURN || actionLocked) return;
            if (game.playerHand.cards.length !== 2) return;
            if (!Explain.contextFor(game).canDouble) return;
            actionLocked = true;
            recordAction('D');

            game.double();
            countNewCards();

            if (game.playerHands.length > 1) {
                // Split hand double
                updateAll();
                if (game.state === GameState.PLAYER_TURN) {
                    moveNumber = 0;
                    syncDecision();
                    actionLocked = false;
                } else {
                    // All hands done
                    UI._hideSectionInstant(UI.elements.actionButtons);
                    UI._animatingDealer = true;
                    await UI.revealHoleCard(game);
                    await UI.dealerHitsAnimated(game);
                    UI._animatingDealer = false;
                    updateAll();
                    actionLocked = false;
                    checkCountQuiz();
                }
                return;
            }

            // Animate the one new card
            const newCard = game.playerHand.cards[game.playerHand.cards.length - 1];
            UI.addCardAnimated(UI.elements.playerCards, newCard, false);

            const score = game.playerHand.score();
            const soft = game.playerHand.isSoft() ? ' (soft)' : '';
            UI.elements.playerScore.textContent = score + soft;
            UI._triggerScoreBounce(UI.elements.playerScore.closest('.score'));

            if (game.state === GameState.RESOLUTION) {
                // Busted on double
                UI.update(game);
                actionLocked = false;
                checkCountQuiz();
                return;
            }

            // Dealer plays (auto-stand after double)
            UI._hideSectionInstant(UI.elements.actionButtons);
            syncDecision();

            UI._animatingDealer = true;
            await UI.revealHoleCard(game);
            await UI.dealerHitsAnimated(game);
            UI._animatingDealer = false;

            UI.update(game);
            actionLocked = false;
            checkCountQuiz();
        });

        // Split
        document.getElementById('split-btn').addEventListener('click', () => {
            if (game.state !== GameState.PLAYER_TURN || actionLocked) return;
            const ctx = Explain.contextFor(game);
            if (!ctx.canSplit) return;
            recordAction('P');

            game.split();
            countNewCards();

            moveNumber = 0;
            syncDecision();
            updateAll();
        });

        // Surrender
        document.getElementById('surrender-btn').addEventListener('click', () => {
            if (game.state !== GameState.PLAYER_TURN || actionLocked) return;
            const ctx = Explain.contextFor(game);
            if (!ctx.canSurrender) return;
            recordAction('R');
            game.surrender();
            countNewCards();
            updateAll();
            checkCountQuiz();
        });

        // Stand
        document.getElementById('stand-btn').addEventListener('click', async () => {
            if (game.state !== GameState.PLAYER_TURN || actionLocked) return;
            actionLocked = true;
            await handleStandOrAdvance();
        });

        // New hand
        document.getElementById('new-hand-btn').addEventListener('click', () => {
            if (actionLocked) return;
            // Dismiss count quiz if showing
            UI.dismissCountQuiz();
            game.newHand();
            decision.close();
            countedCardCount = 0;
            updateAll();
        });

        // Count quiz submit
        function submitCountQuiz() {
            const correct = UI.checkCountQuizAnswer(counter);
            if (correct === null) return;
            progress = Progress.recordCountCheck(progress, correct).state;
            Progress.save(storage(), progress);
            ProgressUI.render(progress);
        }

        document.getElementById('count-quiz-submit').addEventListener('click', submitCountQuiz);

        document.getElementById('count-quiz-input').addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                submitCountQuiz();
            }
        });

        document.getElementById('count-quiz-dismiss').addEventListener('click', () => {
            UI.dismissCountQuiz();
        });

        // ── Drill Mode ──

        document.getElementById('drill-toggle-btn').addEventListener('click', () => {
            if (drill.active) return;
            drill.start(progress); // targets weak cells in unlocked levels
            drillAnswered = false;
            setDrillButtons(true);
            UI.showDrillMode();
            UI.renderDrillHand(drill);
            UI.updateDrillStats(drill);
            document.getElementById('drill-next-btn').style.display = 'none';
        });

        document.getElementById('drill-exit-btn').addEventListener('click', () => {
            drill.stop();
            UI.hideDrillMode();
            updateAll();
        });

        function setDrillButtons(enabled) {
            document.querySelectorAll('.drill-action-btn').forEach(b => { b.disabled = !enabled; });
        }

        // Drill action buttons (one answer per hand)
        document.querySelectorAll('.drill-action-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                if (!drill.active || !drill.currentHand || drillAnswered) return;
                const actionCode = btn.dataset.action;
                const result = drill.answer(actionCode);
                if (result) {
                    drillAnswered = true;
                    setDrillButtons(false);
                    const info = applyProgress(result.key, result.status, false);
                    UI.showDrillFeedback(result, info);
                    UI.updateDrillStats(drill);
                    const next = document.getElementById('drill-next-btn');
                    next.style.display = 'inline-block';
                    next.focus();
                }
            });
        });

        document.getElementById('drill-next-btn').addEventListener('click', () => {
            if (!drill.active) return;
            drill.generateHand(progress);
            drillAnswered = false;
            setDrillButtons(true);
            UI.renderDrillHand(drill);
            document.getElementById('drill-next-btn').style.display = 'none';
        });

        // ── Session Summary ──

        document.getElementById('summary-btn').addEventListener('click', () => {
            if (UI.elements.summarySection && UI.elements.summarySection.style.display === 'block') {
                UI.hideSessionSummary();
            } else {
                UI.showSessionSummary(tracker);
            }
        });
    });
})();
