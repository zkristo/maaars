import { getCardOrThrow } from '@maaars/cards';
import { getNeighbors, getValidSpaces } from './board';
import {
  buildDefaultPayment,
  canPlayPreludeCard,
  canPlayProjectCard,
  canUseCardAction,
  getEffectiveStandardProjectCost,
  getGreeneryPlantCost,
  getPaymentCapabilities,
  getRemovableCardResourceTargets,
} from './modifiers';
import { evaluateMilestoneValue, getNextAwardCost } from './scoring';
import { GameState, PlayerCommand } from './state';

function pickBestSpace(state: GameState, validIds: string[]): string {
  let bestId = validIds[0];
  let bestScore = -999;
  for (const id of validIds) {
    const sp = state.spaces.find((s) => s.id === id)!;
    const adjOceans = getNeighbors(state, sp).filter((n) => n.tile?.kind === 'ocean').length;
    const score = sp.bonuses.length * 3 + adjOceans * 2;
    if (score > bestScore) {
      bestScore = score;
      bestId = id;
    }
  }
  return bestId;
}

export function chooseBotCommand(state: GameState, botPlayerId: string): PlayerCommand | null {
  if (state.phase === 'GAME_OVER') return null;

  if (state.pendingPrompt) {
    if (state.pendingPrompt.playerId !== botPlayerId) return null;
    const prompt = state.pendingPrompt;
    switch (prompt.kind) {
      case 'selectSpace':
        return {
          type: 'RESPOND_PROMPT',
          playerId: botPlayerId,
          promptId: prompt.id,
          spaceId: pickBestSpace(state, prompt.validSpaceIds),
        };
      case 'chooseOption':
        return {
          type: 'RESPOND_PROMPT',
          playerId: botPlayerId,
          promptId: prompt.id,
          optionIndex: 0,
        };
      case 'selectOpponent': {
        const opp =
          prompt.candidates.find((c) => c.playerId !== botPlayerId) ??
          prompt.candidates[0];
        return {
          type: 'RESPOND_PROMPT',
          playerId: botPlayerId,
          promptId: prompt.id,
          targetPlayerId: opp?.playerId,
        };
      }
      case 'selectCard': {
        let pickedIds: string[];
        if (prompt.mode === 'removeAnyCardResource') {
          const oppTarget = prompt.candidateCardIds.find(
            (id) => !id.startsWith(`${botPlayerId}::`),
          );
          pickedIds = oppTarget
            ? [oppTarget]
            : prompt.minSelect > 0
              ? prompt.candidateCardIds.slice(0, prompt.minSelect)
              : [];
        } else {
          pickedIds =
            prompt.minSelect > 0
              ? prompt.candidateCardIds.slice(0, prompt.minSelect)
              : prompt.mode === 'lookAndKeep' &&
                  prompt.buyCost === 3 &&
                  getPaymentCapabilities(state, botPlayerId, { cost: 3 }).maxSpendable >= 3
                ? prompt.candidateCardIds.slice(0, 1)
                : [];
        }
        return {
          type: 'RESPOND_PROMPT',
          playerId: botPlayerId,
          promptId: prompt.id,
          cardIds: pickedIds,
        };
      }
      case 'selectAmount':
        return {
          type: 'RESPOND_PROMPT',
          playerId: botPlayerId,
          promptId: prompt.id,
          amount: prompt.max,
        };
      case 'fundFreeAward':
        return {
          type: 'RESPOND_PROMPT',
          playerId: botPlayerId,
          promptId: prompt.id,
          awardId: prompt.availableAwardIds[0],
        };
    }
  }

  const bot = state.players.find((p) => p.id === botPlayerId);
  if (!bot) return null;

  if (state.phase === 'SETUP_CHOICE') {
    if (bot.setupSubmitted || !bot.setupOffer) return null;
    const corpId =
      bot.setupOffer.corporationIds.find((id) => id !== 'beginner_corporation') ??
      bot.setupOffer.corporationIds[0];
    const corp = getCardOrThrow(corpId);
    const maxAffordable = Math.floor((corp.startingMegaCredits ?? 0) / 3);
    const keepCount = Math.min(4, maxAffordable, bot.setupOffer.projectIds.length);
    return {
      type: 'SUBMIT_SETUP',
      playerId: botPlayerId,
      corporationId: corpId,
      preludeIds: state.options.prelude ? bot.setupOffer.preludeIds.slice(0, 2) : [],
      keepCardIds:
        corpId === 'beginner_corporation'
          ? [...bot.setupOffer.projectIds]
          : bot.setupOffer.projectIds.slice(0, keepCount),
    };
  }

  if (state.phase === 'RESEARCH_PHASE') {
    if (state.options.draftVariant && state.players.length > 1 && bot.draftHand.length > 0 && !bot.draftPickedThisRound) {
      return {
        type: 'SUBMIT_DRAFT',
        playerId: botPlayerId,
        cardId: bot.draftHand[0],
      };
    }
    if (!bot.researchSubmitted && bot.draftHand.length === 0) {
      const spendable = getPaymentCapabilities(state, botPlayerId, { cost: 0 }).maxSpendable;
      const affordable = Math.min(2, Math.floor(spendable / 3), bot.researchOffer.length);
      return {
        type: 'SUBMIT_RESEARCH_BUY',
        playerId: botPlayerId,
        cardIds: bot.researchOffer.slice(0, affordable),
      };
    }
    return null;
  }

  const active = state.players[state.activePlayerIndex];
  if (!active || active.id !== botPlayerId) return null;

  if (state.phase === 'PRELUDE_PHASE') {
    const playablePrelude =
      bot.preludeHand.find((pid) => canPlayPreludeCard(state, botPlayerId, getCardOrThrow(pid)).ok) ??
      bot.preludeHand[0];
    if (!playablePrelude) return null;
    return {
      type: 'PLAY_PRELUDE',
      playerId: botPlayerId,
      cardId: playablePrelude,
    };
  }

  if (state.phase === 'FINAL_GREENERY_PHASE') {
    const plantCost = getGreeneryPlantCost(state, botPlayerId);
    const canPlace =
      bot.stock.plants >= plantCost &&
      getValidSpaces(state, botPlayerId, 'greenery', 'greenery').length > 0;
    return {
      type: 'FINAL_GREENERY_ACTION',
      playerId: botPlayerId,
      convert: canPlace,
    };
  }

  // ACTION_PHASE
  if (!state.options.soloMode && state.actionsTakenThisTurn >= 2) {
    return { type: 'END_TURN', playerId: botPlayerId };
  }

  // 1. Convert plants if ready
  const plantCost = getGreeneryPlantCost(state, botPlayerId);
  if (
    bot.stock.plants >= plantCost &&
    getValidSpaces(state, botPlayerId, 'greenery', 'greenery').length > 0
  ) {
    return { type: 'CONVERT_PLANTS', playerId: botPlayerId };
  }

  // 2. Convert heat if ready and temperature not maxed
  if (bot.stock.heat >= 8 && state.globals.temperature < 8) {
    return { type: 'CONVERT_HEAT', playerId: botPlayerId };
  }

  // 3. Claim milestone if eligible
  if (!state.options.soloMode && state.milestones.filter((m) => m.claimedBy !== null).length < 3) {
    const caps = getPaymentCapabilities(state, botPlayerId, { cost: 8 });
    if (caps.maxSpendable >= 8) {
      const claimable = state.milestones.find(
        (m) => !m.claimedBy && evaluateMilestoneValue(state, botPlayerId, m.id).eligible,
      );
      if (claimable) {
        return {
          type: 'CLAIM_MILESTONE',
          playerId: botPlayerId,
          milestoneId: claimable.id,
          payment: buildDefaultPayment(state, botPlayerId, { cost: 8 }),
        };
      }
    }
  }

  // 4. Use an untapped blue/corp action
  const actionSources: string[] = [
    ...(bot.corporationId ? [bot.corporationId] : []),
    ...bot.tableau,
  ];
  for (const cid of actionSources) {
    if (!canUseCardAction(state, botPlayerId, cid).ok) continue;
    const card = getCardOrThrow(cid);
    if (card.bespoke === 'unmi') {
      return {
        type: 'USE_CARD_ACTION',
        playerId: botPlayerId,
        cardId: cid,
        payment: buildDefaultPayment(state, botPlayerId, { cost: 3 }),
      };
    }
    if (card.bespoke === 'robinson_industries') {
      return {
        type: 'USE_CARD_ACTION',
        playerId: botPlayerId,
        cardId: cid,
        payment: buildDefaultPayment(state, botPlayerId, { cost: 4 }),
      };
    }
    if (card.bespoke === 'search_for_life') {
      return {
        type: 'USE_CARD_ACTION',
        playerId: botPlayerId,
        cardId: cid,
        payment: buildDefaultPayment(state, botPlayerId, { cost: 1 }),
      };
    }
    if (card.action) {
      const firstEff = card.action.effects[0];
      if (
        !state.options.soloMode &&
        firstEff?.op === 'removeCardResource' &&
        firstEff.target === 'anyCard' &&
        firstEff.resourceType
      ) {
        const oppTargets = getRemovableCardResourceTargets(
          state,
          botPlayerId,
          firstEff.resourceType,
          cid,
        ).filter((t) => !t.startsWith(`${botPlayerId}::`));
        if (oppTargets.length === 0) continue;
      }

      const mcNeeded = card.action.cost?.stock?.megacredits ?? 0;
      return {
        type: 'USE_CARD_ACTION',
        playerId: botPlayerId,
        cardId: cid,
        payment:
          mcNeeded > 0
            ? buildDefaultPayment(state, botPlayerId, {
                cost: mcNeeded,
                allowSteel: card.action.cost?.canUseSteel,
                allowTitanium: card.action.cost?.canUseTitanium,
              })
            : undefined,
      };
    }
  }

  // 5. Play highest-cost playable card in hand
  const playableCards = bot.hand
    .map((id) => ({ id, card: getCardOrThrow(id), check: canPlayProjectCard(state, botPlayerId, getCardOrThrow(id)) }))
    .filter((entry) => entry.check.ok)
    .sort((a, b) => b.check.effectiveCost - a.check.effectiveCost);

  if (playableCards.length > 0) {
    const pick = playableCards[0];
    return {
      type: 'PLAY_CARD',
      playerId: botPlayerId,
      cardId: pick.id,
      payment: buildDefaultPayment(state, botPlayerId, {
        cost: pick.check.effectiveCost,
        tags: pick.card.tags,
        reserveHeat: pick.card.id === 'local_heat_trapping' ? 5 : 0,
      }),
    };
  }

  // 6. Standard project if globals aren't done and bot has plenty of M€
  if (state.globals.oceansPlaced < 9) {
    const aqCost = getEffectiveStandardProjectCost(state, botPlayerId, 'aquifer');
    if (getPaymentCapabilities(state, botPlayerId, { cost: aqCost }).maxSpendable >= aqCost) {
      return {
        type: 'STANDARD_PROJECT',
        playerId: botPlayerId,
        projectId: 'aquifer',
        payment: buildDefaultPayment(state, botPlayerId, { cost: aqCost }),
      };
    }
  }
  if (state.globals.temperature < 8) {
    const astCost = getEffectiveStandardProjectCost(state, botPlayerId, 'asteroid');
    if (getPaymentCapabilities(state, botPlayerId, { cost: astCost }).maxSpendable >= astCost) {
      return {
        type: 'STANDARD_PROJECT',
        playerId: botPlayerId,
        projectId: 'asteroid',
        payment: buildDefaultPayment(state, botPlayerId, { cost: astCost }),
      };
    }
  }
  if (state.globals.oxygen < 14) {
    const grCost = getEffectiveStandardProjectCost(state, botPlayerId, 'greenery');
    if (getPaymentCapabilities(state, botPlayerId, { cost: grCost }).maxSpendable >= grCost) {
      return {
        type: 'STANDARD_PROJECT',
        playerId: botPlayerId,
        projectId: 'greenery',
        payment: buildDefaultPayment(state, botPlayerId, { cost: grCost }),
      };
    }
  }
  if (!state.options.soloMode && bot.stock.megacredits >= 25) {
    const awardCost = getNextAwardCost(state);
    if (awardCost !== null && bot.stock.megacredits >= awardCost) {
      const openAw = state.awards.find((a) => !a.fundedBy);
      if (openAw) {
        return {
          type: 'FUND_AWARD',
          playerId: botPlayerId,
          awardId: openAw.id,
          payment: buildDefaultPayment(state, botPlayerId, { cost: awardCost }),
        };
      }
    }
  }

  if (!state.options.soloMode && state.actionsTakenThisTurn > 0) {
    return { type: 'END_TURN', playerId: botPlayerId };
  }
  return { type: 'PASS_GENERATION', playerId: botPlayerId };
}
