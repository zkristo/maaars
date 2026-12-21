import { getCardOrThrow, STANDARD_PROJECTS_BY_ID } from '@maaars/cards';
import { countMarsCities, getValidSpaces } from './board';
import { startBespokeAction, startBespokeCard } from './bespoke';
import {
  canPlayPreludeCard,
  canPlayProjectCard,
  canUseCardAction,
  checkRequirementSpec,
  getEffectiveStandardProjectCost,
  getGreeneryPlantCost,
  getPaymentCapabilities,
  getRoboticWorkforceProductionEffects,
  validateAndDeductPayment,
} from './modifiers';
import { emitGameEvent } from './observers';
import { drawCards, drainResolution, placeTileOnSpace, raiseGlobalParam } from './effects';
import {
  computeFinalScores,
  evaluateMilestoneValue,
  getNextAwardCost,
} from './scoring';
import {
  appendLog,
  GameEvent,
  GameState,
  PlayerCommand,
  PlayerState,
  QueuedStep,
} from './state';

export interface StepResult {
  state: GameState;
  events: GameEvent[];
}

function areGlobalsMaxed(state: GameState): boolean {
  return (
    state.globals.temperature >= 8 &&
    state.globals.oxygen >= 14 &&
    state.globals.oceansPlaced >= 9
  );
}

function getPlayerOrThrow(state: GameState, playerId: string): PlayerState {
  const player = state.players.find((p) => p.id === playerId);
  if (!player) throw new Error(`Unknown player: ${playerId}`);
  return player;
}

function assertActivePlayer(state: GameState, playerId: string): PlayerState {
  const active = state.players[state.activePlayerIndex];
  if (!active || active.id !== playerId) {
    throw new Error(`It is not ${playerId}'s turn (active: ${active?.id}).`);
  }
  return active;
}

function playCardIntoPlay(
  state: GameState,
  player: PlayerState,
  cardId: string,
  options?: { skipPreludeMcStockCost?: boolean },
): void {
  const card = getCardOrThrow(cardId);
  if (card.type === 'event') {
    player.playedEvents.push(cardId);
  } else {
    player.tableau.push(cardId);
  }

  const rawOnPlay = options?.skipPreludeMcStockCost
    ? (card.onPlay ?? []).filter(
        (eff) => !(eff.op === 'stock' && (eff.delta.megacredits ?? 0) < 0),
      )
    : (card.onPlay ?? []);

  // Enqueue direct onPlay or bespoke steps BEFORE emitting cardPlayed so card finishes before later triggers,
  // while derived observer reactions fire cleanly on `cardPlayed`!
  const onPlaySteps: QueuedStep[] = card.bespoke
    ? startBespokeCard(state, player.id, cardId)
    : rawOnPlay.map((effect) => ({
        playerId: player.id,
        sourceCardId: cardId,
        effect,
      }));

  const prevReactionLen = state.reactionQueue.length;
  emitGameEvent(state, { kind: 'cardPlayed', actorId: player.id, card });

  // For Moss / Nitrophilic Moss, resolve Viral Enhancers (+1 plant) before onPlay deducts plants
  // so a player at 0/1 plants finishes at 0 plants rather than clamping negative to 0 and adding +1.
  const immediateSteps: QueuedStep[] = [];
  if (cardId === 'moss' || cardId === 'nitrophilic_moss') {
    const keptReactions = [];
    for (let i = 0; i < state.reactionQueue.length; i++) {
      const rx = state.reactionQueue[i];
      if (i >= prevReactionLen && rx.sourceCardId === 'viral_enhancers' && rx.ownerId === player.id) {
        immediateSteps.push(
          ...rx.effects.map((effect) => ({
            playerId: rx.ownerId,
            sourceCardId: rx.sourceCardId,
            eventCardId: rx.eventCardId,
            effect,
          })),
        );
      } else {
        keptReactions.push(rx);
      }
    }
    state.reactionQueue = keptReactions;
  }

  state.effectStack.unshift(...immediateSteps, ...onPlaySteps);
  appendLog(state, `${player.name} played ${card.name}.`, player.id, {
    actionKind: card.type === 'prelude' ? 'playPrelude' : 'playCard',
    cardId: card.id,
  });
}

function maybeTriggerFirstAction(state: GameState): void {
  if (state.phase !== 'ACTION_PHASE' || state.pendingPrompt) return;
  const active = state.players[state.activePlayerIndex];
  if (!active || !active.pendingFirstAction || !active.corporationId) return;

  active.pendingFirstAction = false;
  const corp = getCardOrThrow(active.corporationId);
  if (!corp.firstAction || corp.firstAction.length === 0) return;

  if (
    corp.firstAction.length === 1 &&
    corp.firstAction[0].op === 'fundFreeAward' &&
    (state.options.soloMode ||
      state.awards.filter((a) => a.fundedBy !== null).length >= 3 ||
      state.awards.every((a) => a.fundedBy !== null))
  ) {
    appendLog(
      state,
      `${active.name} skipped ${corp.name} first action (no award slots available).`,
      active.id,
    );
    return;
  }

  appendLog(state, `${active.name} resolves ${corp.name} first action.`, active.id);
  const steps = corp.firstAction.map((effect) => ({
    playerId: active.id,
    sourceCardId: corp.id,
    effect,
  }));
  state.effectStack.unshift(...steps);
  drainResolution(state);

  // Corp firstAction counts as the first action of turn 1
  state.actionsTakenThisTurn = 1;
  if (!state.pendingPrompt && state.options.soloMode) {
    // In Solo mode a player keeps taking actions until passing
    state.actionsTakenThisTurn = 0;
  }
}

function advanceAfterAction(state: GameState): void {
  if (state.pendingPrompt || state.effectStack.length > 0 || state.reactionQueue.length > 0) {
    return;
  }

  if (state.phase === 'PRELUDE_PHASE') {
    const active = state.players[state.activePlayerIndex];
    if (active.preludeHand.length > 0) {
      return;
    }
    const nextIdx = findNextIndexWith(
      state.players,
      state.activePlayerIndex,
      (p) => p.preludeHand.length > 0,
    );
    if (nextIdx !== -1) {
      state.activePlayerIndex = nextIdx;
      return;
    }
    // All preludes complete -> enter ACTION_PHASE starting at firstPlayerIndex
    state.phase = 'ACTION_PHASE';
    state.activePlayerIndex = state.firstPlayerIndex;
    state.actionsTakenThisTurn = 0;
    appendLog(state, `Generation ${state.generation} Action Phase begins.`);
    maybeTriggerFirstAction(state);
    return;
  }

  if (state.phase === 'ACTION_PHASE') {
    if (state.options.soloMode) {
      state.actionsTakenThisTurn = 0;
      if (state.players[0].passedThisGen) {
        runProductionAndSolarPhase(state);
      }
      return;
    }

    const active = state.players[state.activePlayerIndex];
    if (active.passedThisGen || state.actionsTakenThisTurn >= 2) {
      rotateToNextUnpassedPlayer(state);
    }
    return;
  }

  if (state.phase === 'FINAL_GREENERY_PHASE') {
    advanceFinalGreeneryIfNeeded(state);
  }
}

function findNextIndexWith(
  players: PlayerState[],
  fromIdx: number,
  pred: (p: PlayerState) => boolean,
): number {
  const n = players.length;
  for (let offset = 1; offset <= n; offset++) {
    const idx = (fromIdx + offset) % n;
    if (pred(players[idx])) return idx;
  }
  return -1;
}

function rotateToNextUnpassedPlayer(state: GameState): void {
  const nextIdx = findNextIndexWith(
    state.players,
    state.activePlayerIndex,
    (p) => !p.passedThisGen,
  );
  if (nextIdx === -1) {
    runProductionAndSolarPhase(state);
    return;
  }
  state.activePlayerIndex = nextIdx;
  state.actionsTakenThisTurn = 0;
  maybeTriggerFirstAction(state);
}

function runProductionAndSolarPhase(state: GameState): void {
  appendLog(state, `--- Production Phase (End of Generation ${state.generation}) ---`);

  for (const p of state.players) {
    p.stock.heat += p.stock.energy;
    p.stock.energy = 0;

    p.stock.megacredits += Math.max(0, p.tr + p.production.megacredits);
    p.stock.steel += p.production.steel;
    p.stock.titanium += p.production.titanium;
    p.stock.plants += p.production.plants;
    p.stock.energy += p.production.energy;
    p.stock.heat += p.production.heat;

    p.usedActionCardIds = [];
    p.passedThisGen = false;
    p.trRaisedThisGeneration = false;
    p.transientModifiers = [];
  }

  // Solo mode ends after Generation 14 (or 12 with Prelude)
  if (state.options.soloMode && state.generation >= state.soloMaxGenerations) {
    state.soloWon = areGlobalsMaxed(state);
    enterFinalGreeneryPhase(state);
    return;
  }

  if (!state.options.soloMode && areGlobalsMaxed(state)) {
    enterFinalGreeneryPhase(state);
    return;
  }

  // Advance to next generation + Research Phase
  state.generation += 1;
  state.firstPlayerIndex = (state.firstPlayerIndex + 1) % state.players.length;
  state.activePlayerIndex = state.firstPlayerIndex;
  state.actionsTakenThisTurn = 0;

  if (state.options.soloMode) {
    state.soloWon = null;
  }

  // Deal 4 cards per player for Research Phase
  state.phase = 'RESEARCH_PHASE';
  state.draftRound = 0;
  state.draftBuffer = {};

  for (const p of state.players) {
    const cards = drawCards(state, 4);
    p.draftPickedThisRound = false;
    p.researchSubmitted = false;
    if (state.options.draftVariant && state.players.length > 1) {
      p.draftHand = cards;
      p.researchOffer = [];
    } else {
      p.draftHand = [];
      p.researchOffer = cards;
    }
  }

  appendLog(
    state,
    `Generation ${state.generation} Research Phase${state.options.draftVariant && state.players.length > 1 ? ' (Drafting)' : ''}.`,
  );
}

function hasValidGreenerySpace(state: GameState, playerId: string): boolean {
  return getValidSpaces(state, playerId, 'greenery', 'greenery').length > 0;
}

function enterFinalGreeneryPhase(state: GameState): void {
  state.phase = 'FINAL_GREENERY_PHASE';
  state.finalGreeneryPlayerIndex = state.firstPlayerIndex;
  const startEligible = findNextIndexWith(
    state.players,
    (state.firstPlayerIndex - 1 + state.players.length) % state.players.length,
    (p) =>
      !p.passedThisGen &&
      p.stock.plants >= getGreeneryPlantCost(state, p.id) &&
      hasValidGreenerySpace(state, p.id),
  );
  if (startEligible === -1) {
    finishGame(state);
    return;
  }
  state.finalGreeneryPlayerIndex = startEligible;
  state.activePlayerIndex = startEligible;
  appendLog(state, 'Final Greenery Phase begins.');
}

function advanceFinalGreeneryIfNeeded(state: GameState): void {
  if (state.pendingPrompt || state.effectStack.length > 0 || state.reactionQueue.length > 0) {
    return;
  }
  const cur = state.players[state.finalGreeneryPlayerIndex];
  if (
    cur &&
    !cur.passedThisGen &&
    cur.stock.plants >= getGreeneryPlantCost(state, cur.id) &&
    hasValidGreenerySpace(state, cur.id)
  ) {
    return;
  }
  if (cur) cur.passedThisGen = true;
  const next = findNextIndexWith(
    state.players,
    state.finalGreeneryPlayerIndex,
    (p) =>
      !p.passedThisGen &&
      p.stock.plants >= getGreeneryPlantCost(state, p.id) &&
      hasValidGreenerySpace(state, p.id),
  );
  if (next === -1) {
    finishGame(state);
    return;
  }
  state.finalGreeneryPlayerIndex = next;
  state.activePlayerIndex = next;
}

function finishGame(state: GameState): void {
  state.phase = 'GAME_OVER';
  if (state.options.soloMode && state.soloWon === null) {
    state.soloWon = areGlobalsMaxed(state);
  }
  state.finalScores = computeFinalScores(state);
  appendLog(
    state,
    `Game Over! Winner: ${state.finalScores[0]?.name ?? 'Solo'} (${state.finalScores[0]?.total ?? 0} VP).`,
  );
}

function finalizeSetupIfAllReady(state: GameState): void {
  if (!state.players.every((p) => p.setupSubmitted !== null)) return;

  for (let i = 0; i < state.players.length; i++) {
    const p = state.players[i];
    const sub = p.setupSubmitted!;
    const offer = p.setupOffer!;
    const corp = getCardOrThrow(sub.corporationId);

    const isBeginner = corp.id === 'beginner_corporation';
    const keepIds = isBeginner ? [...offer.projectIds] : sub.keepCardIds;
    const discardIds = offer.projectIds.filter((id) => !keepIds.includes(id));
    state.discardPile.push(...discardIds);

    p.corporationId = corp.id;
    p.stock.megacredits = (corp.startingMegaCredits ?? 0) - (isBeginner ? 0 : keepIds.length * 3);
    p.hand = keepIds;
    p.preludeHand = state.options.prelude ? [...sub.preludeIds] : [];
    p.pendingFirstAction = Boolean(corp.firstAction && corp.firstAction.length > 0);
    p.setupOffer = null;

    // Immediate corp onPlay (production, stock)
    if (corp.onPlay && corp.onPlay.length > 0) {
      state.effectStack.push(
        ...corp.onPlay.map((effect) => ({
          playerId: p.id,
          sourceCardId: corp.id,
          effect,
        })),
      );
    }

    // Corp card enters play -> trigger derived observers (e.g. Saturn Systems, Point Luna, Vitor)
    emitGameEvent(state, { kind: 'cardPlayed', actorId: p.id, card: corp });
    if (state.options.soloMode && corp.id === 'tharsis_republic') {
      const initialMarsCities = countMarsCities(state);
      if (initialMarsCities > 0) {
        p.production.megacredits += initialMarsCities;
      }
    }
    appendLog(state, `${p.name} chose ${corp.name} (kept ${keepIds.length} cards).`, p.id);
  }

  drainResolution(state);

  if (state.options.prelude && state.players.some((p) => p.preludeHand.length > 0)) {
    state.phase = 'PRELUDE_PHASE';
    state.activePlayerIndex = state.firstPlayerIndex;
    appendLog(state, 'Prelude Phase begins.');
  } else {
    state.phase = 'ACTION_PHASE';
    state.activePlayerIndex = state.firstPlayerIndex;
    state.actionsTakenThisTurn = 0;
    appendLog(state, 'Generation 1 Action Phase begins.');
    maybeTriggerFirstAction(state);
  }
}

export function step(prevState: GameState, command: PlayerCommand): StepResult {
  const state: GameState = structuredClone(prevState);
  const prevLogLen = state.log.length;

  if (state.phase === 'GAME_OVER') {
    throw new Error('Game is already over.');
  }

  // Handle pending prompt resolution first
  if (state.pendingPrompt) {
    if (command.type !== 'RESPOND_PROMPT') {
      throw new Error(`Expected RESPOND_PROMPT for ${state.pendingPrompt.id}.`);
    }
    if (command.promptId !== state.pendingPrompt.id) {
      throw new Error(`Prompt mismatch: expected ${state.pendingPrompt.id}.`);
    }
    if (command.playerId !== state.pendingPrompt.playerId) {
      throw new Error(`Prompt belongs to ${state.pendingPrompt.playerId}.`);
    }

    const prompt = state.pendingPrompt;
    const player = getPlayerOrThrow(state, command.playerId);
    state.pendingPrompt = null;

    switch (prompt.kind) {
      case 'selectSpace': {
        if (!command.spaceId || !prompt.validSpaceIds.includes(command.spaceId)) {
          throw new Error('Invalid space selected.');
        }
        if (prompt.afterPlacedBespoke === 'land_claim') {
          const sp = state.spaces.find((s) => s.id === command.spaceId)!;
          sp.claimedBy = player.id;
          appendLog(state, `${player.name} claimed space (${sp.row + 1},${sp.col + 1}).`, player.id);
        } else {
          placeTileOnSpace(state, player.id, command.spaceId, prompt.tileKind, {
            raiseOxygenIfGreenery: prompt.raiseOxygenIfGreenery,
            grantHexBonusProduction: prompt.grantHexBonusProduction,
            sourceCardId: prompt.sourceCardId,
          });
        }
        break;
      }

      case 'chooseOption': {
        if (
          command.optionIndex === undefined ||
          command.optionIndex < 0 ||
          command.optionIndex >= prompt.options.length
        ) {
          throw new Error('Invalid option selected.');
        }
        const chosen = prompt.options[command.optionIndex];
        if (chosen.cost?.removeResourceOnSelf && prompt.sourceCardId) {
          player.cardResources[prompt.sourceCardId] = Math.max(
            0,
            (player.cardResources[prompt.sourceCardId] ?? 0) - chosen.cost.removeResourceOnSelf,
          );
        }
        if (chosen.cost?.stock) {
          for (const [r, amt] of Object.entries(chosen.cost.stock)) {
            if (amt !== undefined) player.stock[r as keyof typeof player.stock] -= amt;
          }
        }
        // Check synthetic Flooding target choice
        const firstEff = chosen.effects[0];
        if (
          firstEff &&
          firstEff.op === 'chooseOne' &&
          firstEff.title?.startsWith('__flooding_target__:')
        ) {
          const oppId = firstEff.title.split(':')[1];
          const opp = getPlayerOrThrow(state, oppId);
          const loss = Math.min(4, opp.stock.megacredits);
          opp.stock.megacredits -= loss;
          appendLog(state, `${player.name} used Flooding to remove ${loss} M€ from ${opp.name}.`, player.id);
        } else {
          state.effectStack.unshift(
            ...chosen.effects.map((effect) => ({
              playerId: player.id,
              sourceCardId: prompt.sourceCardId,
              eventCardId: prompt.eventCardId,
              effect,
            })),
          );
        }
        break;
      }

      case 'selectOpponent': {
        if (command.targetPlayerId) {
          const valid = prompt.candidates.some((c) => c.playerId === command.targetPlayerId);
          if (!valid) throw new Error('Invalid target player.');
          const target = getPlayerOrThrow(state, command.targetPlayerId);
          if (prompt.mode === 'stock') {
            const removed = Math.min(prompt.maxAmount, target.stock[prompt.resource]);
            target.stock[prompt.resource] -= removed;
            if (prompt.steal) player.stock[prompt.resource] += removed;
            appendLog(
              state,
              `${player.name} ${prompt.steal ? 'stole' : 'removed'} ${removed} ${prompt.resource} from ${target.name}.`,
              player.id,
            );
          } else {
            const minAllowed = prompt.resource === 'megacredits' ? -5 : 0;
            target.production[prompt.resource] = Math.max(
              minAllowed,
              target.production[prompt.resource] - prompt.maxAmount,
            );
            appendLog(
              state,
              `${player.name} decreased ${target.name}'s ${prompt.resource} production by ${prompt.maxAmount}.`,
              player.id,
            );
          }
        } else if (!prompt.optional) {
          throw new Error('Target selection is mandatory.');
        }
        break;
      }

      case 'selectCard': {
        const picked = command.cardIds ?? [];
        if (picked.length < prompt.minSelect || picked.length > prompt.maxSelect) {
          throw new Error(`Select between ${prompt.minSelect} and ${prompt.maxSelect} cards.`);
        }
        for (const cid of picked) {
          if (!prompt.candidateCardIds.includes(cid)) {
            throw new Error(`Card ${cid} is not a valid candidate.`);
          }
        }

        if (prompt.mode === 'addResource') {
          const targetId = picked[0];
          player.cardResources[targetId] =
            (player.cardResources[targetId] ?? 0) + (prompt.amount ?? 1);
        } else if (prompt.mode === 'removeAnyCardResource') {
          if (picked.length === 1) {
            const [ownerId, cid] = picked[0].split('::');
            const owner = getPlayerOrThrow(state, ownerId);
            owner.cardResources[cid] = Math.max(
              0,
              (owner.cardResources[cid] ?? 0) - (prompt.amount ?? 1),
            );
          }
        } else if (prompt.mode === 'lookAndKeep') {
          const buyCost = prompt.buyCost ?? 0;
          const totalCost = picked.length * buyCost;
          if (totalCost > 0) {
            const payRes = validateAndDeductPayment(state, player.id, command.payment, {
              cost: totalCost,
            });
            if (!payRes.ok) {
              throw new Error(payRes.reason ?? 'Not enough M€ to buy kept card(s).');
            }
          }
          player.hand.push(...picked);
          const rejected = prompt.candidateCardIds.filter((id) => !picked.includes(id));
          state.discardPile.push(...rejected);
        } else if (prompt.mode === 'discardAndDraw') {
          if (picked.length === 1) {
            player.hand = player.hand.filter((id) => id !== picked[0]);
            state.discardPile.push(picked[0]);
            player.hand.push(...drawCards(state, 1));
            appendLog(state, `${player.name} discarded a card to draw 1 (Mars University).`, player.id);
          }
        } else if (prompt.mode === 'discardForMc') {
          for (const cid of picked) {
            player.hand = player.hand.filter((id) => id !== cid);
            state.discardPile.push(cid);
          }
          player.stock.megacredits += picked.length;
          appendLog(state, `${player.name} sold ${picked.length} patent(s) for ${picked.length} M€.`, player.id, {
            actionKind: 'standardProject',
            targetId: 'sell_patents',
          });
        } else if (prompt.mode === 'roboticWorkforce') {
          const prodOps = getRoboticWorkforceProductionEffects(state, player.id, picked[0]);
          if (!prodOps) {
            throw new Error('Selected Building card production cannot be copied.');
          }
          state.effectStack.unshift(
            ...prodOps.map((effect) => ({
              playerId: player.id,
              sourceCardId: prompt.sourceCardId,
              effect,
            })),
          );
        } else if (prompt.mode === 'eccentricSponsor' || prompt.mode === 'ecologyExperts') {
          if (picked.length === 1) {
            const targetId = picked[0];
            const card = getCardOrThrow(targetId);
            const check = canPlayProjectCard(state, player.id, card);
            if (!check.ok) {
              player.transientModifiers = [];
              throw new Error(check.reason ?? 'Cannot play selected card.');
            }
            const payRes = validateAndDeductPayment(state, player.id, command.payment, {
              cost: check.effectiveCost,
              tags: card.tags,
              reserveHeat: card.id === 'local_heat_trapping' ? 5 : 0,
            });
            if (!payRes.ok) {
              player.transientModifiers = [];
              throw new Error(payRes.reason);
            }
            player.transientModifiers = [];
            player.hand = player.hand.filter((id) => id !== targetId);
            playCardIntoPlay(state, player, targetId);
          } else {
            player.transientModifiers = [];
          }
        } else if (prompt.mode === 'playPrelude') {
          const chosenId = picked[0];
          const chosenCard = getCardOrThrow(chosenId);
          const check = canPlayPreludeCard(state, player.id, chosenCard);
          if (!check.ok) {
            throw new Error(check.reason ?? 'Cannot play selected Prelude card.');
          }
          if (check.mcCost > 0) {
            const payRes = validateAndDeductPayment(state, player.id, command.payment, {
              cost: check.mcCost,
            });
            if (!payRes.ok) throw new Error(payRes.reason);
          }
          playCardIntoPlay(state, player, chosenId, {
            skipPreludeMcStockCost: check.mcCost > 0,
          });
        }
        break;
      }

      case 'selectAmount': {
        const amt = command.amount ?? 0;
        if (amt < prompt.min || amt > prompt.max) {
          throw new Error(`Amount must be between ${prompt.min} and ${prompt.max}.`);
        }
        if (prompt.mode === 'insulation') {
          player.production.heat -= amt;
          player.production.megacredits += amt;
          appendLog(state, `${player.name} converted ${amt} Heat prod to M€ prod (Insulation).`, player.id);
        } else if (prompt.mode === 'power_infrastructure') {
          player.stock.energy -= amt;
          player.stock.megacredits += amt;
          appendLog(state, `${player.name} converted ${amt} Energy to ${amt} M€ (Power Infrastructure).`, player.id, {
            actionKind: 'cardAction',
            cardId: 'power_infrastructure',
          });
        }
        break;
      }

      case 'fundFreeAward': {
        if (!command.awardId || !prompt.availableAwardIds.includes(command.awardId)) {
          throw new Error('Invalid award selection.');
        }
        const aw = state.awards.find((a) => a.id === command.awardId)!;
        aw.fundedBy = player.id;
        appendLog(state, `${player.name} funded ${aw.id} award for free (Vitor).`, player.id, {
          actionKind: 'award',
          targetId: aw.id,
        });
        break;
      }
    }

    drainResolution(state);
    // Enforce -5 M€ production floor once card and its reactions finish resolving
    if (!state.pendingPrompt && state.effectStack.length === 0 && state.reactionQueue.length === 0) {
      if (player.production.megacredits < -5) {
        player.production.megacredits = -5;
      }
    }
    advanceAfterAction(state);
    return {
      state,
      events: state.log.slice(prevLogLen).map((l) => ({ type: 'log', message: l.message })),
    };
  }

  // Phase-specific commands
  if (command.type === 'SUBMIT_SETUP') {
    if (state.phase !== 'SETUP_CHOICE') throw new Error('Not in setup phase.');
    const player = getPlayerOrThrow(state, command.playerId);
    const offer = player.setupOffer;
    if (!offer || player.setupSubmitted) throw new Error('Setup already submitted.');
    if (!offer.corporationIds.includes(command.corporationId)) {
      throw new Error('Invalid corporation choice.');
    }
    const corp = getCardOrThrow(command.corporationId);
    const isBeginner = corp.id === 'beginner_corporation';
    const keepIds = isBeginner ? [...offer.projectIds] : command.keepCardIds;
    for (const cid of keepIds) {
      if (!offer.projectIds.includes(cid)) throw new Error('Invalid project card in setup.');
    }
    if (!isBeginner && keepIds.length * 3 > (corp.startingMegaCredits ?? 0)) {
      throw new Error('Cannot afford that many initial cards.');
    }
    if (state.options.prelude) {
      if (command.preludeIds.length !== 2) throw new Error('Must select exactly 2 Prelude cards.');
      for (const pid of command.preludeIds) {
        if (!offer.preludeIds.includes(pid)) throw new Error('Invalid prelude card.');
      }
    }

    player.setupSubmitted = {
      corporationId: command.corporationId,
      preludeIds: state.options.prelude ? [...command.preludeIds] : [],
      keepCardIds: keepIds,
    };
    finalizeSetupIfAllReady(state);
    return {
      state,
      events: state.log.slice(prevLogLen).map((l) => ({ type: 'log', message: l.message })),
    };
  }

  if (command.type === 'PLAY_PRELUDE') {
    if (state.phase !== 'PRELUDE_PHASE') throw new Error('Not in prelude phase.');
    const player = assertActivePlayer(state, command.playerId);
    if (!player.preludeHand.includes(command.cardId)) {
      throw new Error('Prelude card not in hand.');
    }
    const card = getCardOrThrow(command.cardId);
    const check = canPlayPreludeCard(state, player.id, card);

    player.preludeHand = player.preludeHand.filter((id) => id !== command.cardId);
    if (!check.ok) {
      player.stock.megacredits += 15;
      appendLog(
        state,
        `${player.name} could not play ${card.name}; discarded it for 15 M€.`,
        player.id,
      );
      advanceAfterAction(state);
      return {
        state,
        events: state.log.slice(prevLogLen).map((l) => ({ type: 'log', message: l.message })),
      };
    }

    if (check.mcCost > 0) {
      const payRes = validateAndDeductPayment(state, player.id, command.payment, {
        cost: check.mcCost,
      });
      if (!payRes.ok) throw new Error(payRes.reason);
    }

    playCardIntoPlay(state, player, command.cardId, {
      skipPreludeMcStockCost: check.mcCost > 0,
    });
    drainResolution(state);
    advanceAfterAction(state);
    return {
      state,
      events: state.log.slice(prevLogLen).map((l) => ({ type: 'log', message: l.message })),
    };
  }

  if (command.type === 'SUBMIT_DRAFT') {
    if (state.phase !== 'RESEARCH_PHASE' || !state.options.draftVariant || state.players.length <= 1) {
      throw new Error('Drafting is not currently active.');
    }
    const player = getPlayerOrThrow(state, command.playerId);
    if (player.draftPickedThisRound || !player.draftHand.includes(command.cardId)) {
      throw new Error('Invalid draft pick.');
    }
    player.draftHand = player.draftHand.filter((id) => id !== command.cardId);
    player.draftPickedThisRound = true;
    state.draftBuffer[player.id] = [...(state.draftBuffer[player.id] ?? []), command.cardId];

    if (state.players.every((p) => p.draftPickedThisRound)) {
      state.draftRound += 1;
      const n = state.players.length;
      if (state.draftRound < 3) {
        // Rotate remaining draft hands left (even gen) / right (odd gen)
        const dir = state.generation % 2 === 0 ? 1 : -1;
        const oldHands = state.players.map((p) => p.draftHand);
        for (let i = 0; i < n; i++) {
          const fromIdx = (i - dir + n) % n;
          state.players[i].draftHand = oldHands[fromIdx];
          state.players[i].draftPickedThisRound = false;
        }
      } else {
        // Last remaining card goes to the receiver's buffer automatically
        const dir = state.generation % 2 === 0 ? 1 : -1;
        for (let i = 0; i < n; i++) {
          const fromIdx = (i - dir + n) % n;
          const last = state.players[fromIdx].draftHand;
          state.players[i].researchOffer = [...(state.draftBuffer[state.players[i].id] ?? []), ...last];
          state.players[i].draftHand = [];
          state.players[i].draftPickedThisRound = false;
        }
        state.draftBuffer = {};
      }
    }
    return {
      state,
      events: state.log.slice(prevLogLen).map((l) => ({ type: 'log', message: l.message })),
    };
  }

  if (command.type === 'SUBMIT_RESEARCH_BUY') {
    if (state.phase !== 'RESEARCH_PHASE') throw new Error('Not in research phase.');
    const player = getPlayerOrThrow(state, command.playerId);
    if (player.researchSubmitted || player.draftHand.length > 0) {
      throw new Error('Not ready to buy research cards.');
    }
    for (const cid of command.cardIds) {
      if (!player.researchOffer.includes(cid)) throw new Error('Invalid card in research offer.');
    }
    const cost = command.cardIds.length * 3;
    if (cost > 0) {
      const payRes = validateAndDeductPayment(state, player.id, command.payment, { cost });
      if (!payRes.ok) {
        throw new Error(payRes.reason ?? `Cannot afford ${command.cardIds.length} cards (${cost} M€).`);
      }
    }
    player.hand.push(...command.cardIds);
    const rejected = player.researchOffer.filter((id) => !command.cardIds.includes(id));
    state.discardPile.push(...rejected);
    player.researchOffer = [];
    player.researchSubmitted = true;
    appendLog(state, `${player.name} bought ${command.cardIds.length} card(s) in Research.`, player.id);

    if (state.players.every((p) => p.researchSubmitted)) {
      state.phase = 'ACTION_PHASE';
      state.activePlayerIndex = state.firstPlayerIndex;
      state.actionsTakenThisTurn = 0;
      appendLog(state, `Generation ${state.generation} Action Phase begins.`);
    }
    return {
      state,
      events: state.log.slice(prevLogLen).map((l) => ({ type: 'log', message: l.message })),
    };
  }

  if (command.type === 'FINAL_GREENERY_ACTION') {
    if (state.phase !== 'FINAL_GREENERY_PHASE') throw new Error('Not in final greenery phase.');
    const player = assertActivePlayer(state, command.playerId);
    const cost = getGreeneryPlantCost(state, player.id);
    if (!command.convert || player.stock.plants < cost || !hasValidGreenerySpace(state, player.id)) {
      player.passedThisGen = true;
      advanceFinalGreeneryIfNeeded(state);
      return {
        state,
        events: state.log.slice(prevLogLen).map((l) => ({ type: 'log', message: l.message })),
      };
    }

    player.stock.plants -= cost;
    state.effectStack.unshift({
      playerId: player.id,
      effect: { op: 'placeTile', tile: 'greenery', rule: 'greenery', raiseOxygenIfGreenery: false },
    });
    drainResolution(state);
    advanceAfterAction(state);
    return {
      state,
      events: state.log.slice(prevLogLen).map((l) => ({ type: 'log', message: l.message })),
    };
  }

  // ACTION_PHASE commands
  if (state.phase !== 'ACTION_PHASE') {
    throw new Error(`Command ${command.type} is only valid in ACTION_PHASE.`);
  }
  const player = assertActivePlayer(state, command.playerId);

  if (command.type === 'END_TURN') {
    if (state.actionsTakenThisTurn < 1 && !state.options.soloMode) {
      throw new Error('Must take at least 1 action or Pass for the generation.');
    }
    rotateToNextUnpassedPlayer(state);
    return {
      state,
      events: state.log.slice(prevLogLen).map((l) => ({ type: 'log', message: l.message })),
    };
  }

  if (command.type === 'PASS_GENERATION') {
    if (state.actionsTakenThisTurn > 0 && !state.options.soloMode) {
      throw new Error('Use End Turn after taking an action; Pass is taken at the start of a turn.');
    }
    player.passedThisGen = true;
    appendLog(state, `${player.name} passed for Generation ${state.generation}.`, player.id);
    if (state.options.soloMode) {
      runProductionAndSolarPhase(state);
    } else {
      rotateToNextUnpassedPlayer(state);
    }
    return {
      state,
      events: state.log.slice(prevLogLen).map((l) => ({ type: 'log', message: l.message })),
    };
  }

  if (!state.options.soloMode && state.actionsTakenThisTurn >= 2) {
    throw new Error('Already took 2 actions this turn.');
  }

  if (command.type === 'PLAY_CARD') {
    if (!player.hand.includes(command.cardId)) throw new Error('Card not in hand.');
    const card = getCardOrThrow(command.cardId);
    const check = canPlayProjectCard(state, player.id, card);
    if (!check.ok) throw new Error(check.reason ?? 'Cannot play card.');

    const payRes = validateAndDeductPayment(state, player.id, command.payment, {
      cost: check.effectiveCost,
      tags: card.tags,
      reserveHeat: card.id === 'local_heat_trapping' ? 5 : 0,
    });
    if (!payRes.ok) throw new Error(payRes.reason);

    player.transientModifiers = [];
    player.hand = player.hand.filter((id) => id !== command.cardId);
    playCardIntoPlay(state, player, command.cardId);
  } else if (command.type === 'USE_CARD_ACTION') {
    const actionCheck = canUseCardAction(state, player.id, command.cardId);
    if (!actionCheck.ok) {
      throw new Error(actionCheck.reason ?? 'Cannot use action.');
    }
    const card = getCardOrThrow(command.cardId);

    if (
      card.bespoke === 'search_for_life' ||
      card.bespoke === 'power_infrastructure' ||
      card.bespoke === 'robinson_industries' ||
      card.bespoke === 'unmi'
    ) {
      const res = startBespokeAction(state, player.id, card.id, command.payment);
      if (!res.ok) throw new Error(res.reason ?? 'Cannot use action.');
      player.usedActionCardIds.push(card.id);
      if (card.bespoke === 'robinson_industries') {
        appendLog(state, `${player.name} activated ${card.name}.`, player.id, {
          actionKind: 'cardAction',
          cardId: card.id,
        });
      }
      if (res.steps && res.steps.length > 0) state.effectStack.unshift(...res.steps);
    } else {
      if (!card.action) throw new Error('Card has no repeatable action.');

      const cost = card.action.cost;
      if (cost?.removeResourceOnSelf) {
        if ((player.cardResources[card.id] ?? 0) < cost.removeResourceOnSelf) {
          throw new Error('Not enough resources on card.');
        }
        player.cardResources[card.id] -= cost.removeResourceOnSelf;
      }

      if (cost?.stock) {
        const mcCost = cost.stock.megacredits ?? 0;
        if (mcCost > 0) {
          const payRes = validateAndDeductPayment(state, player.id, command.payment, {
            cost: mcCost,
            allowSteel: cost.canUseSteel,
            allowTitanium: cost.canUseTitanium,
          });
          if (!payRes.ok) throw new Error(payRes.reason);
        }
        for (const [k, v] of Object.entries(cost.stock)) {
          if (k === 'megacredits' || v === undefined) continue;
          if (player.stock[k as keyof typeof player.stock] < v) {
            throw new Error(`Requires ${v} ${k}.`);
          }
          player.stock[k as keyof typeof player.stock] -= v;
        }
      }

      const firstEffect = card.action.effects[0];
      if (
        command.optionIndex !== undefined &&
        card.action.effects.length === 1 &&
        firstEffect?.op === 'chooseOne'
      ) {
        const chosen = firstEffect.options[command.optionIndex];
        if (!chosen) throw new Error('Invalid action option.');
        const optReq = checkRequirementSpec(state, player.id, chosen.requires, card.id);
        if (!optReq.ok) throw new Error(optReq.reason);
        if (chosen.cost?.removeResourceOnSelf) {
          if ((player.cardResources[card.id] ?? 0) < chosen.cost.removeResourceOnSelf) {
            throw new Error('Not enough resources on card.');
          }
        }
        if (chosen.cost?.stock) {
          for (const [k, v] of Object.entries(chosen.cost.stock)) {
            if (v !== undefined && player.stock[k as keyof typeof player.stock] < v) {
              throw new Error(`Requires ${v} ${k}.`);
            }
          }
        }
        if (
          chosen.effects.length === 1 &&
          chosen.effects[0].op === 'addCardResource' &&
          chosen.effects[0].target === 'chooseOwnCard'
        ) {
          const eff = chosen.effects[0];
          const hasMatch = player.tableau.some((id) => getCardOrThrow(id).resourceType === eff.resourceType);
          if (!hasMatch) throw new Error('No valid target card for resource.');
        }

        if (chosen.cost?.removeResourceOnSelf) {
          player.cardResources[card.id] -= chosen.cost.removeResourceOnSelf;
        }
        if (chosen.cost?.stock) {
          for (const [k, v] of Object.entries(chosen.cost.stock)) {
            if (v !== undefined) player.stock[k as keyof typeof player.stock] -= v;
          }
        }

        player.usedActionCardIds.push(card.id);
        state.effectStack.unshift(
          ...chosen.effects.map((effect) => ({
            playerId: player.id,
            sourceCardId: card.id,
            effect,
          })),
        );
        appendLog(state, `${player.name} activated ${card.name}.`, player.id, {
          actionKind: 'cardAction',
          cardId: card.id,
        });
      } else {
        player.usedActionCardIds.push(card.id);
        state.effectStack.unshift(
          ...card.action.effects.map((effect) => ({
            playerId: player.id,
            sourceCardId: card.id,
            effect,
          })),
        );
        appendLog(state, `${player.name} activated ${card.name}.`, player.id, {
          actionKind: 'cardAction',
          cardId: card.id,
        });
      }
    }
  } else if (command.type === 'STANDARD_PROJECT') {
    const spCost = getEffectiveStandardProjectCost(state, player.id, command.projectId);
    if (command.projectId === 'sell_patents') {
      if (player.hand.length === 0) throw new Error('No cards in hand to sell.');
      state.effectStack.unshift({
        playerId: player.id,
        effect: { op: 'discardForMc' },
      });
    } else {
      if (command.projectId === 'aquifer' && state.globals.oceansPlaced >= 9) {
        throw new Error('All 9 oceans have already been placed.');
      }
      if (command.projectId === 'asteroid' && state.globals.temperature >= 8) {
        throw new Error('Temperature is already at +8°C.');
      }
      if (
        command.projectId === 'city' &&
        getValidSpaces(state, player.id, 'city', 'standard_city').length === 0
      ) {
        throw new Error('No valid spaces for a City tile.');
      }
      if (
        command.projectId === 'greenery' &&
        getValidSpaces(state, player.id, 'greenery', 'greenery').length === 0
      ) {
        throw new Error('No valid spaces for a Greenery tile.');
      }
      const caps = getPaymentCapabilities(state, player.id, { cost: spCost });
      if (caps.maxSpendable < spCost) throw new Error(`Requires ${spCost} M€.`);
      const payRes = validateAndDeductPayment(state, player.id, command.payment, { cost: spCost });
      if (!payRes.ok) throw new Error(payRes.reason);

      const sp = STANDARD_PROJECTS_BY_ID[command.projectId];
      state.effectStack.unshift(
        ...sp.effects.map((effect) => ({
          playerId: player.id,
          effect,
        })),
      );
      emitGameEvent(state, {
        kind: 'standardProjectUsed',
        actorId: player.id,
        projectId: command.projectId,
        baseCost: sp.cost,
      });
      appendLog(state, `${player.name} used Standard Project: ${sp.name}.`, player.id, {
        actionKind: 'standardProject',
        targetId: sp.id,
      });
    }
  } else if (command.type === 'CONVERT_PLANTS') {
    const needed = getGreeneryPlantCost(state, player.id);
    if (player.stock.plants < needed) throw new Error(`Requires ${needed} Plants.`);
    if (!hasValidGreenerySpace(state, player.id)) {
      throw new Error('No valid spaces for a Greenery tile.');
    }
    player.stock.plants -= needed;
    appendLog(state, `${player.name} converted ${needed} Plants into a Greenery.`, player.id, {
      actionKind: 'convertPlants',
    });
    state.effectStack.unshift({
      playerId: player.id,
      effect: { op: 'placeTile', tile: 'greenery', rule: 'greenery', raiseOxygenIfGreenery: true },
    });
  } else if (command.type === 'CONVERT_HEAT') {
    if (player.stock.heat < 8) throw new Error('Requires 8 Heat.');
    if (state.globals.temperature >= 8) throw new Error('Temperature is already maxed.');
    player.stock.heat -= 8;
    raiseGlobalParam(state, player.id, 'temperature', 1);
    appendLog(state, `${player.name} spent 8 Heat to raise temperature.`, player.id, {
      actionKind: 'convertHeat',
    });
  } else if (command.type === 'CLAIM_MILESTONE') {
    if (state.options.soloMode) throw new Error('Milestones are disabled in Solo mode.');
    if (state.milestones.filter((m) => m.claimedBy !== null).length >= 3) {
      throw new Error('Maximum of 3 milestones already claimed.');
    }
    const ms = state.milestones.find((m) => m.id === command.milestoneId);
    if (!ms || ms.claimedBy) throw new Error('Milestone not available.');
    const evalRes = evaluateMilestoneValue(state, player.id, ms.id);
    if (!evalRes.eligible) throw new Error('You do not meet the milestone requirement.');
    const payRes = validateAndDeductPayment(state, player.id, command.payment, { cost: 8 });
    if (!payRes.ok) throw new Error(payRes.reason);
    ms.claimedBy = player.id;
    appendLog(state, `${player.name} claimed milestone ${ms.id}!`, player.id, {
      actionKind: 'milestone',
      targetId: ms.id,
    });
  } else if (command.type === 'FUND_AWARD') {
    if (state.options.soloMode) throw new Error('Awards are disabled in Solo mode.');
    const cost = getNextAwardCost(state);
    if (cost === null) throw new Error('Maximum of 3 awards already funded.');
    const aw = state.awards.find((a) => a.id === command.awardId);
    if (!aw || aw.fundedBy) throw new Error('Award already funded.');
    const payRes = validateAndDeductPayment(state, player.id, command.payment, { cost });
    if (!payRes.ok) throw new Error(payRes.reason);
    aw.fundedBy = player.id;
    appendLog(state, `${player.name} funded award ${aw.id} for ${cost} M€!`, player.id, {
      actionKind: 'award',
      targetId: aw.id,
    });
  }

  if (!state.options.soloMode) {
    state.actionsTakenThisTurn += 1;
  }

  drainResolution(state);
  if (!state.pendingPrompt && state.effectStack.length === 0 && state.reactionQueue.length === 0) {
    if (player.production.megacredits < -5) {
      player.production.megacredits = -5;
    }
  }
  advanceAfterAction(state);

  return {
    state,
    events: state.log.slice(prevLogLen).map((l) => ({ type: 'log', message: l.message })),
  };
}
