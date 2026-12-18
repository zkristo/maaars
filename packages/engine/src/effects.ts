import {
  CardDef,
  CardResource,
  CountPerSpec,
  Effect,
  getCardOrThrow,
  Resource,
  Tag,
} from '@maaars/cards';
import {
  countAllCities,
  countMarsCities,
  getNeighbors,
  getSpaceById,
  getValidSpaces,
  isCityTileKind,
} from './board';
import { executeBespokeStep } from './bespoke';
import {
  canPlayPreludeCard,
  checkRequirementSpec,
  countPlayerTags,
  getPaymentCapabilities,
  getRemovableCardResourceTargets,
  isProtectedFromAttack,
} from './modifiers';
import { emitGameEvent } from './observers';
import { shuffleWithRng } from './rng';
import { appendLog, GameState, QueuedStep } from './state';

export function drawCards(
  state: GameState,
  count: number,
  tagFilter?: Tag,
): string[] {
  const drawn: string[] = [];
  const discardedNames: string[] = [];
  let safety = state.deck.length + state.discardPile.length + 5;

  while (drawn.length < count && safety-- > 0) {
    if (state.deck.length === 0) {
      if (state.discardPile.length === 0) break;
      state.deck = shuffleWithRng(state.discardPile, state);
      state.discardPile = [];
    }
    const id = state.deck.shift();
    if (!id) break;
    if (!tagFilter) {
      drawn.push(id);
    } else {
      const card = getCardOrThrow(id);
      if (card.tags.includes(tagFilter)) {
        drawn.push(id);
      } else {
        state.discardPile.push(id);
        discardedNames.push(card.name);
      }
    }
  }
  if (tagFilter) {
    const keptNames = drawn.map((id) => getCardOrThrow(id).name);
    appendLog(
      state,
      `Revealed for ${tagFilter} tag: kept ${keptNames.join(', ') || 'none'}${discardedNames.length > 0 ? `; discarded ${discardedNames.join(', ')}` : ''}.`,
    );
  }
  return drawn;
}

export function evaluateCountPer(
  state: GameState,
  playerId: string,
  per: CountPerSpec,
): number {
  let raw = 0;
  if (per.tag) {
    if (per.owner === 'opponents') {
      for (const p of state.players) {
        if (p.id === playerId) continue;
        // Opponent tag counting cards like Toll Station exclude wild tags per rules
        raw += countPlayerTags(state, p.id, per.tag, { includeWild: false });
      }
    } else if (per.owner === 'any') {
      for (const p of state.players) {
        raw += countPlayerTags(state, p.id, per.tag, { includeWild: p.id === playerId });
      }
    } else {
      raw = countPlayerTags(state, playerId, per.tag, { includeWild: true });
    }
  } else if (per.citiesOnMars) {
    raw = countMarsCities(state);
  } else if (per.tile === 'city') {
    raw = countAllCities(state);
  } else if (per.tile === 'greenery') {
    raw = state.spaces.filter((s) => s.tile?.kind === 'greenery').length;
  } else if (per.tile === 'ocean') {
    raw = state.globals.oceansPlaced;
  }

  const divided = per.divisor ? Math.floor(raw / per.divisor) : raw;
  return per.multiplier ? divided * per.multiplier : divided;
}

export function raiseGlobalParam(
  state: GameState,
  playerId: string,
  param: 'temperature' | 'oxygen',
  steps: number,
): void {
  const player = state.players.find((p) => p.id === playerId);
  if (!player) return;

  if (param === 'temperature') {
    for (let i = 0; i < steps; i++) {
      if (state.globals.temperature >= 8) break;
      state.globals.temperature += 2;
      player.tr += 1;
      player.trRaisedThisGeneration = true;

      if (state.globals.temperature === -24 || state.globals.temperature === -20) {
        player.production.heat += 1;
        appendLog(
          state,
          `${player.name} reached ${state.globals.temperature}°C bonus (+1 Heat production).`,
          playerId,
        );
      } else if (state.globals.temperature === 0 && state.globals.oceansPlaced < 9) {
        appendLog(state, `${player.name} reached 0°C bonus (Place 1 Ocean tile).`, playerId);
        state.effectStack.unshift({
          playerId,
          effect: { op: 'placeTile', tile: 'ocean', rule: 'ocean' },
        });
      }
    }
  } else if (param === 'oxygen') {
    for (let i = 0; i < steps; i++) {
      if (state.globals.oxygen >= 14) break;
      state.globals.oxygen += 1;
      player.tr += 1;
      player.trRaisedThisGeneration = true;

      if (state.globals.oxygen === 8 && state.globals.temperature < 8) {
        appendLog(state, `${player.name} reached 8% O₂ bonus (+2°C Temperature).`, playerId);
        raiseGlobalParam(state, playerId, 'temperature', 1);
      }
    }
  }
}

export function placeTileOnSpace(
  state: GameState,
  playerId: string,
  spaceId: string,
  tileKind: string,
  options: {
    raiseOxygenIfGreenery?: boolean;
    grantHexBonusProduction?: boolean;
    sourceCardId?: string;
  } = {},
): void {
  const player = state.players.find((p) => p.id === playerId);
  const space = getSpaceById(state, spaceId);
  if (!player || space.tile) return;

  if (tileKind === 'ocean' && state.globals.oceansPlaced >= 9) {
    return;
  }

  space.tile = {
    kind: tileKind,
    ownerId: tileKind === 'ocean' ? 'neutral' : playerId,
  };
  space.claimedBy = null;

  if (tileKind === 'ocean') {
    state.globals.oceansPlaced += 1;
    player.tr += 1;
    player.trRaisedThisGeneration = true;
  }

  // Grant hex placement bonuses
  const gainedBonusResources: Resource[] = [];
  for (const bonus of space.bonuses) {
    if (bonus === 'steel') {
      player.stock.steel += 1;
      gainedBonusResources.push('steel');
    } else if (bonus === 'titanium') {
      player.stock.titanium += 1;
      gainedBonusResources.push('titanium');
    } else if (bonus === 'plants') {
      player.stock.plants += 1;
      gainedBonusResources.push('plants');
    } else if (bonus === 'draw') {
      const drawn = drawCards(state, 1);
      player.hand.push(...drawn);
    }
  }

  // Mining Area / Mining Rights production gain matching hex bonus
  if (options.grantHexBonusProduction) {
    if (space.bonuses.includes('titanium')) {
      player.production.titanium += 1;
      space.tile.miningResource = 'titanium';
    } else if (space.bonuses.includes('steel')) {
      player.production.steel += 1;
      space.tile.miningResource = 'steel';
    }
  }

  // Adjacent ocean rebate (+2 M€ per adjacent ocean)
  const neighbors = getNeighbors(state, space);
  const adjacentOceans = neighbors.filter((n) => n.tile?.kind === 'ocean').length;
  if (adjacentOceans > 0) {
    player.stock.megacredits += adjacentOceans * 2;
  }

  appendLog(
    state,
    `${player.name} placed ${tileKind.replace(/_/g, ' ')} on ${space.label ?? `(${space.row + 1},${space.col + 1})`}.`,
    playerId,
  );

  // Oxygen raise for greenery (except final greenery phase where oxygen is already maxed)
  if (tileKind === 'greenery' && options.raiseOxygenIfGreenery !== false) {
    raiseGlobalParam(state, playerId, 'oxygen', 1);
  }

  const prevReactionLen = state.reactionQueue.length;

  // Emit tilePlaced and placementBonusGained events to derived observers
  emitGameEvent(state, {
    kind: 'tilePlaced',
    actorId: playerId,
    tileKind: isCityTileKind(tileKind) ? 'city' : tileKind,
    spaceType: space.spaceType,
  });

  if (gainedBonusResources.length > 0) {
    emitGameEvent(state, {
      kind: 'placementBonusGained',
      actorId: playerId,
      bonusResources: gainedBonusResources,
    });
  }

  // Flooding card post-ocean trigger (unshift before immediateSteps so tile reactions run first)
  if (options.sourceCardId === 'flooding' && tileKind === 'ocean') {
    state.effectStack.unshift({
      playerId,
      sourceCardId: 'flooding',
      bespokeStep: 'flooding_after_ocean',
      placedSpaceId: spaceId,
    });
  }

  // Drain tile-triggered reactions immediately before remaining steps of the active card
  // (e.g., Arctic Algae gains +2 plants on Comet/GIA/0°C ocean before plant removal).
  const tileReactions = state.reactionQueue.splice(prevReactionLen);
  if (tileReactions.length > 0) {
    const immediateSteps: QueuedStep[] = tileReactions.flatMap((rx) =>
      rx.effects.map((effect) => ({
        playerId: rx.ownerId,
        sourceCardId: rx.sourceCardId,
        eventCardId: rx.eventCardId,
        effect,
      })),
    );
    state.effectStack.unshift(...immediateSteps);
  }
}

function executeSingleStep(state: GameState, step: QueuedStep): void {
  if (step.bespokeStep) {
    executeBespokeStep(state, step);
    return;
  }
  const effect = step.effect;
  if (!effect) return;
  const player = state.players.find((p) => p.id === step.playerId);
  if (!player) return;

  switch (effect.op) {
    case 'stock': {
      for (const [k, v] of Object.entries(effect.delta)) {
        if (v !== undefined) {
          player.stock[k as Resource] = Math.max(0, player.stock[k as Resource] + v);
        }
      }
      return;
    }

    case 'production': {
      for (const [k, v] of Object.entries(effect.delta)) {
        if (v !== undefined) {
          const r = k as Resource;
          const min = r === 'megacredits' ? -5 : 0;
          // Note: allow temporary dip during Immigrant City before its own +1 reaction drains
          if (step.sourceCardId === 'immigrant_city' && r === 'megacredits') {
            player.production[r] += v;
          } else {
            player.production[r] = Math.max(min, player.production[r] + v);
          }
        }
      }
      return;
    }

    case 'scaledStock': {
      const amount = evaluateCountPer(state, player.id, effect.per);
      player.stock[effect.resource] += amount;
      return;
    }

    case 'scaledProduction': {
      const amount = evaluateCountPer(state, player.id, effect.per);
      player.production[effect.resource] += amount;
      return;
    }

    case 'tr': {
      player.tr += effect.steps;
      if (effect.steps > 0) player.trRaisedThisGeneration = true;
      return;
    }

    case 'scaledTr': {
      const steps = evaluateCountPer(state, player.id, effect.per);
      player.tr += steps;
      if (steps > 0) player.trRaisedThisGeneration = true;
      return;
    }

    case 'global': {
      raiseGlobalParam(state, player.id, effect.param, effect.steps);
      return;
    }

    case 'placeTile': {
      const valid = getValidSpaces(state, player.id, effect.tile, effect.rule);
      if (valid.length === 0) return;
      if (valid.length === 1) {
        placeTileOnSpace(state, player.id, valid[0].id, effect.tile, {
          raiseOxygenIfGreenery: effect.raiseOxygenIfGreenery,
          grantHexBonusProduction: effect.grantHexBonusProduction,
          sourceCardId: step.sourceCardId,
        });
        return;
      }
      state.pendingPrompt = {
        kind: 'selectSpace',
        id: `prompt-${state.promptSeq++}`,
        playerId: player.id,
        title: `Place ${effect.tile.replace(/_/g, ' ')} tile`,
        sourceCardId: step.sourceCardId,
        tileKind: effect.tile,
        validSpaceIds: valid.map((s) => s.id),
        raiseOxygenIfGreenery: effect.raiseOxygenIfGreenery,
        grantHexBonusProduction: effect.grantHexBonusProduction,
      };
      return;
    }

    case 'draw': {
      const drawn = drawCards(state, effect.count, effect.tagFilter);
      player.hand.push(...drawn);
      return;
    }

    case 'lookAndKeep': {
      const revealed = drawCards(state, effect.draw);
      if (revealed.length === 0) return;
      const buyCost = effect.buyCost ?? 0;
      if (
        buyCost > 0 &&
        getPaymentCapabilities(state, player.id, { cost: buyCost }).maxSpendable < buyCost
      ) {
        state.discardPile.push(...revealed);
        appendLog(state, `${player.name} could not afford to keep revealed card (${buyCost} M€).`, player.id);
        return;
      }
      state.pendingPrompt = {
        kind: 'selectCard',
        id: `prompt-${state.promptSeq++}`,
        playerId: player.id,
        title:
          buyCost > 0
            ? `Keep card for ${buyCost} M€ or discard`
            : `Select ${effect.keep} card(s) to keep`,
        sourceCardId: step.sourceCardId,
        mode: 'lookAndKeep',
        candidateCardIds: revealed,
        minSelect: buyCost > 0 ? 0 : Math.min(effect.keep, revealed.length),
        maxSelect: Math.min(effect.keep, revealed.length),
        buyCost,
      };
      return;
    }

    case 'discardAndDraw': {
      if (player.hand.length === 0) return;
      state.pendingPrompt = {
        kind: 'selectCard',
        id: `prompt-${state.promptSeq++}`,
        playerId: player.id,
        title: 'Mars University: Optionally discard 1 card to draw 1 card',
        sourceCardId: step.sourceCardId,
        mode: 'discardAndDraw',
        candidateCardIds: [...player.hand],
        minSelect: effect.optional ? 0 : 1,
        maxSelect: effect.maxDiscard ?? 1,
      };
      return;
    }

    case 'discardForMc': {
      if (player.hand.length === 0) return;
      state.pendingPrompt = {
        kind: 'selectCard',
        id: `prompt-${state.promptSeq++}`,
        playerId: player.id,
        title: 'Sell Patents: Select cards to discard for 1 M€ each',
        sourceCardId: step.sourceCardId,
        mode: 'discardForMc',
        candidateCardIds: [...player.hand],
        minSelect: 1,
        maxSelect: player.hand.length,
      };
      return;
    }

    case 'fundFreeAward': {
      if (state.options.soloMode) return;
      const fundedCount = state.awards.filter((a) => a.fundedBy !== null).length;
      if (fundedCount >= 3) return;
      const openAwards = state.awards.filter((a) => a.fundedBy === null).map((a) => a.id);
      if (openAwards.length === 0) return;
      state.pendingPrompt = {
        kind: 'fundFreeAward',
        id: `prompt-${state.promptSeq++}`,
        playerId: player.id,
        title: 'Vitor: Fund an Award for free',
        availableAwardIds: openAwards,
      };
      return;
    }

    case 'playPreludeFromDraw': {
      const drawn = state.preludeDeck.splice(0, effect.draw);
      if (drawn.length === 0) return;
      const playable = drawn.filter((id) =>
        canPlayPreludeCard(state, player.id, getCardOrThrow(id)).ok,
      );
      if (playable.length === 0) {
        player.stock.megacredits += 15;
        appendLog(
          state,
          `${player.name} drew no playable Preludes for Valley Trust and gained 15 M€.`,
          player.id,
        );
        return;
      }
      state.pendingPrompt = {
        kind: 'selectCard',
        id: `prompt-${state.promptSeq++}`,
        playerId: player.id,
        title: 'Valley Trust: Select 1 Prelude card to play',
        sourceCardId: step.sourceCardId,
        mode: 'playPrelude',
        candidateCardIds: playable,
        minSelect: 1,
        maxSelect: 1,
      };
      return;
    }

    case 'addCardResource': {
      if (effect.target === 'self' && step.sourceCardId) {
        const card = getCardOrThrow(step.sourceCardId);
        if (card.resourceType) {
          player.cardResources[card.id] = (player.cardResources[card.id] ?? 0) + effect.amount;
        }
        return;
      }
      if (effect.target === 'eventCard' && step.eventCardId) {
        const card = getCardOrThrow(step.eventCardId);
        if (card.resourceType) {
          player.cardResources[card.id] = (player.cardResources[card.id] ?? 0) + effect.amount;
        }
        return;
      }
      // chooseOwnCard
      const ownCandidates = player.tableau.filter((id) => {
        const c = getCardOrThrow(id);
        if (!c.resourceType) return false;
        if (effect.resourceType && c.resourceType !== effect.resourceType) return false;
        if (effect.tagFilter && !c.tags.includes(effect.tagFilter)) return false;
        if (effect.minExisting !== undefined && (player.cardResources[id] ?? 0) < effect.minExisting) {
          return false;
        }
        return true;
      });
      if (ownCandidates.length === 0) return;
      state.pendingPrompt = {
        kind: 'selectCard',
        id: `prompt-${state.promptSeq++}`,
        playerId: player.id,
        title: `Add ${effect.amount} ${effect.resourceType ?? 'resource'}(s) to a card`,
        sourceCardId: step.sourceCardId,
        mode: 'addResource',
        candidateCardIds: ownCandidates,
        minSelect: 1,
        maxSelect: 1,
        resourceType: effect.resourceType,
        amount: effect.amount,
      };
      return;
    }

    case 'removeCardResource': {
      if (effect.target === 'self' && step.sourceCardId) {
        player.cardResources[step.sourceCardId] = Math.max(
          0,
          (player.cardResources[step.sourceCardId] ?? 0) - effect.amount,
        );
        return;
      }
      // anyCard across all players (Ants / Predators / Virus)
      if (state.options.soloMode) return;
      const candidateCardIds = effect.resourceType
        ? getRemovableCardResourceTargets(state, player.id, effect.resourceType, step.sourceCardId)
        : [];
      if (candidateCardIds.length === 0) {
        if (step.sourceCardId && step.sourceCardId !== 'virus') {
          state.effectStack = state.effectStack.filter(
            (s) =>
              !(
                s.sourceCardId === step.sourceCardId &&
                s.effect?.op === 'addCardResource' &&
                s.effect.target === 'self'
              ),
          );
        }
        return;
      }
      state.pendingPrompt = {
        kind: 'selectCard',
        id: `prompt-${state.promptSeq++}`,
        playerId: player.id,
        title: `Remove ${effect.amount} ${effect.resourceType ?? 'resource'}(s) from any card`,
        sourceCardId: step.sourceCardId,
        mode: 'removeAnyCardResource',
        candidateCardIds,
        minSelect: step.sourceCardId === 'virus' ? 0 : 1,
        maxSelect: 1,
        resourceType: effect.resourceType,
        amount: effect.amount,
      };
      return;
    }

    case 'targetOpponentStock': {
      if (state.options.soloMode) {
        if (effect.steal) {
          player.stock[effect.resource] += effect.maxAmount;
        }
        return;
      }
      const candidates = state.players
        .filter((p) => {
          if (p.id === player.id) return false;
          if (effect.resource === 'plants' && isProtectedFromAttack(state, p.id, 'plants')) {
            return false;
          }
          return p.stock[effect.resource] > 0;
        })
        .map((p) => ({
          playerId: p.id,
          name: p.name,
          currentAmount: p.stock[effect.resource],
        }));

      if (candidates.length === 0) return;
      state.pendingPrompt = {
        kind: 'selectOpponent',
        id: `prompt-${state.promptSeq++}`,
        playerId: player.id,
        title: `${effect.steal ? 'Steal' : 'Remove'} up to ${effect.maxAmount} ${effect.resource}`,
        sourceCardId: step.sourceCardId,
        resource: effect.resource,
        maxAmount: effect.maxAmount,
        mode: 'stock',
        steal: effect.steal,
        optional: true,
        candidates,
      };
      return;
    }

    case 'targetOpponentProduction': {
      if (state.options.soloMode) return;
      const minAllowed = effect.resource === 'megacredits' ? -5 : 0;
      const candidates = state.players
        .filter((p) => p.production[effect.resource] - effect.amount >= minAllowed)
        .map((p) => ({
          playerId: p.id,
          name: p.id === player.id ? `${p.name} (You)` : p.name,
          currentAmount: p.production[effect.resource],
        }));

      if (candidates.length === 0) return;
      const isMandatory = effect.mandatory !== false;
      if (candidates.length === 1 && isMandatory) {
        const target = state.players.find((p) => p.id === candidates[0].playerId)!;
        target.production[effect.resource] = Math.max(
          minAllowed,
          target.production[effect.resource] - effect.amount,
        );
        appendLog(
          state,
          `${player.name} reduced ${target.name}'s ${effect.resource} production by ${effect.amount}.`,
          player.id,
        );
        return;
      }
      state.pendingPrompt = {
        kind: 'selectOpponent',
        id: `prompt-${state.promptSeq++}`,
        playerId: player.id,
        title: `Decrease any player's ${effect.resource} production by ${effect.amount}`,
        sourceCardId: step.sourceCardId,
        resource: effect.resource,
        maxAmount: effect.amount,
        mode: 'production',
        optional: !isMandatory,
        candidates,
      };
      return;
    }

    case 'transientModifier': {
      player.transientModifiers.push(effect.modifier);
      return;
    }

    case 'chooseOne': {
      const legalOptions = effect.options
        .map((opt, sourceOptionIndex) => ({ opt, sourceOptionIndex }))
        .filter(({ opt }) => {
          const reqOk = checkRequirementSpec(state, player.id, opt.requires, step.sourceCardId).ok;
          if (!reqOk) return false;
          if (opt.cost?.removeResourceOnSelf && step.sourceCardId) {
            if ((player.cardResources[step.sourceCardId] ?? 0) < opt.cost.removeResourceOnSelf) {
              return false;
            }
          }
          if (opt.cost?.stock) {
            for (const [res, amt] of Object.entries(opt.cost.stock)) {
              if (amt !== undefined && player.stock[res as Resource] < amt) return false;
            }
          }
          // Check if option adds resource to own card, but player has no matching card
          if (
            opt.effects.length === 1 &&
            opt.effects[0].op === 'addCardResource' &&
            opt.effects[0].target === 'chooseOwnCard'
          ) {
            const eff = opt.effects[0];
            const hasMatch = player.tableau.some((id) => {
              const c = getCardOrThrow(id);
              return c.resourceType === eff.resourceType;
            });
            if (!hasMatch) return false;
          }
          return true;
        });

      if (legalOptions.length === 0) return;

      state.pendingPrompt = {
        kind: 'chooseOption',
        id: `prompt-${state.promptSeq++}`,
        playerId: player.id,
        title: effect.title ?? 'Choose an option',
        sourceCardId: step.sourceCardId,
        eventCardId: step.eventCardId,
        options: legalOptions.map(({ opt, sourceOptionIndex }) => ({
          ...opt,
          sourceOptionIndex,
        })),
      };
      return;
    }

    case 'if': {
      let passes = true;
      if (effect.test.eventCardHoldsResource && step.eventCardId) {
        const eventCard: CardDef = getCardOrThrow(step.eventCardId);
        passes =
          Boolean(eventCard.resourceType) &&
          effect.test.eventCardHoldsResource.includes(eventCard.resourceType!);
      }
      if (passes && effect.test.minResourceOnSelf !== undefined && step.sourceCardId) {
        passes = (player.cardResources[step.sourceCardId] ?? 0) >= effect.test.minResourceOnSelf;
      }
      if (passes && effect.test.minTags) {
        for (const [tag, minCount] of Object.entries(effect.test.minTags)) {
          if (minCount !== undefined && countPlayerTags(state, player.id, tag as Tag) < minCount) {
            passes = false;
          }
        }
      }
      if (passes && effect.test.globalNotMaxed) {
        if (effect.test.globalNotMaxed === 'temperature') passes = state.globals.temperature < 8;
        if (effect.test.globalNotMaxed === 'oxygen') passes = state.globals.oxygen < 14;
        if (effect.test.globalNotMaxed === 'oceans') passes = state.globals.oceansPlaced < 9;
      }

      const branch = passes ? effect.then : effect.else ?? [];
      const steps = branch.map((e) => ({
        playerId: player.id,
        sourceCardId: step.sourceCardId,
        eventCardId: step.eventCardId,
        effect: e,
      }));
      state.effectStack.unshift(...steps);
      return;
    }
  }
}

export function drainResolution(state: GameState): void {
  let guard = 500;
  while (!state.pendingPrompt && guard-- > 0) {
    if (state.effectStack.length > 0) {
      const nextStep = state.effectStack.shift()!;
      executeSingleStep(state, nextStep);
      continue;
    }
    if (state.reactionQueue.length > 0) {
      const reaction = state.reactionQueue.shift()!;
      const steps: QueuedStep[] = reaction.effects.map((effect) => ({
        playerId: reaction.ownerId,
        sourceCardId: reaction.sourceCardId,
        eventCardId: reaction.eventCardId,
        effect,
      }));
      state.effectStack.unshift(...steps);
      continue;
    }
    break;
  }
}
