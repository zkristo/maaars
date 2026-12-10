import { getCardOrThrow, Resource } from '@maaars/cards';
import { getNeighbors, getSpaceById, getValidSpaces } from './board';
import { canPlayProjectCard, checkRequirementSpec } from './modifiers';
import { appendLog, GameState, QueuedStep } from './state';

export function startBespokeCard(
  state: GameState,
  playerId: string,
  cardId: string,
): QueuedStep[] {
  const card = getCardOrThrow(cardId);
  switch (card.bespoke) {
    case 'robotic_workforce':
      return [{ playerId, sourceCardId: cardId, bespokeStep: 'robotic_workforce' }];
    case 'flooding':
      return [
        {
          playerId,
          sourceCardId: cardId,
          effect: { op: 'placeTile', tile: 'ocean', rule: 'ocean' },
        },
      ];
    case 'land_claim':
      return [{ playerId, sourceCardId: cardId, bespokeStep: 'land_claim' }];
    case 'insulation':
      return [{ playerId, sourceCardId: cardId, bespokeStep: 'insulation' }];
    case 'eccentric_sponsor':
      return [{ playerId, sourceCardId: cardId, bespokeStep: 'eccentric_sponsor' }];
    case 'ecology_experts':
      return [
        ...(card.onPlay ?? []).map((effect) => ({ playerId, sourceCardId: cardId, effect })),
        { playerId, sourceCardId: cardId, bespokeStep: 'ecology_experts' },
      ];
    default:
      return (card.onPlay ?? []).map((effect) => ({ playerId, sourceCardId: cardId, effect }));
  }
}

export function startBespokeAction(
  state: GameState,
  playerId: string,
  cardId: string,
): { ok: boolean; reason?: string; steps?: QueuedStep[] } {
  const card = getCardOrThrow(cardId);
  const player = state.players.find((p) => p.id === playerId);
  if (!player) return { ok: false, reason: 'Player not found' };

  switch (card.bespoke) {
    case 'search_for_life': {
      const req = checkRequirementSpec(state, playerId, card.requirements, card.id);
      if (!req.ok) return { ok: false, reason: req.reason };
      if (player.stock.megacredits < 1) {
        return { ok: false, reason: 'Requires 1 M€' };
      }
      player.stock.megacredits -= 1;

      if (state.deck.length === 0 && state.discardPile.length > 0) {
        // Reshuffle discard if needed
        const combined = [...state.discardPile];
        state.discardPile = [];
        state.deck = combined;
      }
      const topId = state.deck.shift();
      if (!topId) {
        appendLog(state, `${player.name} searched for life, but the deck was empty.`, playerId);
        return { ok: true, steps: [] };
      }
      state.discardPile.push(topId);
      const revealed = getCardOrThrow(topId);
      if (revealed.tags.includes('microbe')) {
        player.cardResources[card.id] = (player.cardResources[card.id] ?? 0) + 1;
        appendLog(
          state,
          `${player.name} revealed ${revealed.name} (Microbe!) and added 1 Science resource to Search For Life.`,
          playerId,
        );
      } else {
        appendLog(
          state,
          `${player.name} revealed ${revealed.name} (no Microbe tag) on Search For Life.`,
          playerId,
        );
      }
      return { ok: true, steps: [] };
    }

    case 'power_infrastructure': {
      if (player.stock.energy < 1) {
        return { ok: false, reason: 'Requires at least 1 Energy' };
      }
      return {
        ok: true,
        steps: [{ playerId, sourceCardId: cardId, bespokeStep: 'power_infrastructure' }],
      };
    }

    case 'robinson_industries': {
      if (player.stock.megacredits < 4) {
        return { ok: false, reason: 'Requires 4 M€' };
      }
      player.stock.megacredits -= 4;
      return {
        ok: true,
        steps: [{ playerId, sourceCardId: cardId, bespokeStep: 'robinson_industries' }],
      };
    }

    case 'unmi': {
      if (!player.trRaisedThisGeneration) {
        return { ok: false, reason: 'TR was not raised this generation' };
      }
      if (player.stock.megacredits < 3) {
        return { ok: false, reason: 'Requires 3 M€' };
      }
      player.stock.megacredits -= 3;
      player.tr += 1;
      appendLog(state, `${player.name} used UNMI to gain +1 TR.`, playerId);
      return { ok: true, steps: [] };
    }

    default:
      return { ok: false, reason: 'Card does not have a bespoke action' };
  }
}

export function executeBespokeStep(state: GameState, step: QueuedStep): void {
  const player = state.players.find((p) => p.id === step.playerId);
  if (!player) return;

  switch (step.bespokeStep) {
    case 'robotic_workforce': {
      const candidates = player.tableau.filter((id) => {
        const c = getCardOrThrow(id);
        if (!c.tags.includes('building') && !c.tags.includes('wild')) return false;
        const prodOps = (c.onPlay ?? []).filter((e) => e.op === 'production');
        if (prodOps.length === 0) return false;
        return prodOps.every((op) => {
          if (op.op !== 'production') return true;
          return Object.entries(op.delta).every(([r, d]) => {
            if (!d || d >= 0) return true;
            const min = r === 'megacredits' ? -5 : 0;
            return player.production[r as Resource] + d >= min;
          });
        });
      });

      if (candidates.length === 0) {
        appendLog(state, `${player.name} had no eligible Building production box to copy.`, player.id);
        return;
      }
      state.pendingPrompt = {
        kind: 'selectCard',
        id: `prompt-${state.promptSeq++}`,
        playerId: player.id,
        title: 'Robotic Workforce: Select a Building card to copy its production box',
        sourceCardId: step.sourceCardId,
        mode: 'roboticWorkforce',
        candidateCardIds: candidates,
        minSelect: 1,
        maxSelect: 1,
      };
      return;
    }

    case 'flooding_after_ocean': {
      if (!step.placedSpaceId || state.players.length <= 1) return;
      const space = getSpaceById(state, step.placedSpaceId);
      const adjacentOwners = new Set<string>();
      for (const n of getNeighbors(state, space)) {
        if (n.tile && n.tile.ownerId !== 'neutral' && n.tile.ownerId !== player.id) {
          adjacentOwners.add(n.tile.ownerId);
        }
      }
      if (adjacentOwners.size === 0) return;

      const options = [...adjacentOwners].map((ownerId) => {
        const opp = state.players.find((p) => p.id === ownerId)!;
        const loss = Math.min(4, opp.stock.megacredits);
        return {
          label: `Remove ${loss} M€ from ${opp.name}`,
          effects: [],
          bespokeChoice: { kind: 'flooding_attack' as const, targetPlayerId: ownerId },
        };
      });
      options.push({
        label: 'Do not remove M€',
        effects: [],
        bespokeChoice: { kind: 'flooding_attack' as const, targetPlayerId: '' },
      });

      state.pendingPrompt = {
        kind: 'chooseOption',
        id: `prompt-${state.promptSeq++}`,
        playerId: player.id,
        title: 'Flooding: Optionally remove 4 M€ from an adjacent tile owner',
        sourceCardId: step.sourceCardId,
        options: options.map((o) => ({
          label: o.label,
          effects:
            o.bespokeChoice.targetPlayerId
              ? [
                  {
                    op: 'chooseOne',
                    title: `__flooding_target__:${o.bespokeChoice.targetPlayerId}`,
                    options: [],
                  },
                ]
              : [],
        })),
      };
      return;
    }

    case 'land_claim': {
      const valid = state.spaces.filter(
        (s) => s.spaceType === 'land' && !s.noctis && !s.tile && !s.claimedBy,
      );
      if (valid.length === 0) return;
      state.pendingPrompt = {
        kind: 'selectSpace',
        id: `prompt-${state.promptSeq++}`,
        playerId: player.id,
        title: 'Land Claim: Select an empty non-reserved area to reserve',
        sourceCardId: step.sourceCardId,
        tileKind: 'claim',
        validSpaceIds: valid.map((s) => s.id),
        afterPlacedBespoke: 'land_claim',
      };
      return;
    }

    case 'insulation': {
      if (player.production.heat <= 0) return;
      state.pendingPrompt = {
        kind: 'selectAmount',
        id: `prompt-${state.promptSeq++}`,
        playerId: player.id,
        title: 'Insulation: Convert Heat production to M€ production',
        sourceCardId: step.sourceCardId,
        mode: 'insulation',
        min: 1,
        max: player.production.heat,
      };
      return;
    }

    case 'power_infrastructure': {
      if (player.stock.energy <= 0) return;
      state.pendingPrompt = {
        kind: 'selectAmount',
        id: `prompt-${state.promptSeq++}`,
        playerId: player.id,
        title: 'Power Infrastructure: Spend Energy to gain equal M€',
        sourceCardId: step.sourceCardId,
        mode: 'power_infrastructure',
        min: 1,
        max: player.stock.energy,
      };
      return;
    }

    case 'robinson_industries': {
      const resources: Resource[] = ['megacredits', 'steel', 'titanium', 'plants', 'energy', 'heat'];
      const minVal = Math.min(...resources.map((r) => player.production[r]));
      const lowest = resources.filter((r) => player.production[r] === minVal);
      state.pendingPrompt = {
        kind: 'chooseOption',
        id: `prompt-${state.promptSeq++}`,
        playerId: player.id,
        title: `Robinson Industries: Increase one lowest production (${minVal})`,
        sourceCardId: step.sourceCardId,
        options: lowest.map((res) => ({
          label: `Increase ${res} production (+1)`,
          effects: [{ op: 'production', delta: { [res]: 1 } }],
          robinsonResource: res,
        })),
      };
      return;
    }

    case 'eccentric_sponsor': {
      player.transientModifiers.push({ kind: 'cardDiscount', amount: 25 });
      const playable = player.hand.filter((id) => canPlayProjectCard(state, player.id, getCardOrThrow(id)).ok);
      if (playable.length === 0) {
        player.transientModifiers = [];
        appendLog(state, `${player.name} had no playable card for Eccentric Sponsor.`, player.id);
        return;
      }
      state.pendingPrompt = {
        kind: 'selectCard',
        id: `prompt-${state.promptSeq++}`,
        playerId: player.id,
        title: 'Eccentric Sponsor: Select a card from hand to play (-25 M€)',
        sourceCardId: step.sourceCardId,
        mode: 'eccentricSponsor',
        candidateCardIds: playable,
        minSelect: 0,
        maxSelect: 1,
      };
      return;
    }

    case 'ecology_experts': {
      player.transientModifiers.push({ kind: 'globalRequirementOffset', amount: 50 });
      const playable = player.hand.filter((id) => canPlayProjectCard(state, player.id, getCardOrThrow(id)).ok);
      if (playable.length === 0) {
        player.transientModifiers = [];
        appendLog(state, `${player.name} had no playable card for Ecology Experts.`, player.id);
        return;
      }
      state.pendingPrompt = {
        kind: 'selectCard',
        id: `prompt-${state.promptSeq++}`,
        playerId: player.id,
        title: 'Ecology Experts: Select a card from hand to play ignoring global requirements',
        sourceCardId: step.sourceCardId,
        mode: 'ecologyExperts',
        candidateCardIds: playable,
        minSelect: 0,
        maxSelect: 1,
      };
      return;
    }
  }
}
