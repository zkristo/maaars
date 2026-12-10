import { getCardOrThrow } from '@maaars/cards';
import { countAllCities, getNeighbors, isCityTileKind } from './board';
import { countPlayerTags } from './modifiers';
import { FinalScoreBreakdown, GameState } from './state';

export function evaluateMilestoneValue(
  state: GameState,
  playerId: string,
  milestoneId: string,
): { value: number; target: number; eligible: boolean } {
  const player = state.players.find((p) => p.id === playerId);
  if (!player) return { value: 0, target: 1, eligible: false };

  switch (milestoneId) {
    case 'terraformer': {
      const value = player.tr;
      return { value, target: 35, eligible: value >= 35 };
    }
    case 'mayor': {
      const value = state.spaces.filter(
        (s) => s.tile && s.tile.ownerId === playerId && isCityTileKind(s.tile.kind),
      ).length;
      return { value, target: 3, eligible: value >= 3 };
    }
    case 'gardener': {
      const value = state.spaces.filter(
        (s) => s.tile && s.tile.ownerId === playerId && s.tile.kind === 'greenery',
      ).length;
      return { value, target: 3, eligible: value >= 3 };
    }
    case 'builder': {
      const value = countPlayerTags(state, playerId, 'building', { includeWild: true });
      return { value, target: 8, eligible: value >= 8 };
    }
    case 'planner': {
      const value = player.hand.length;
      return { value, target: 16, eligible: value >= 16 };
    }
    default:
      return { value: 0, target: 99, eligible: false };
  }
}

export function evaluateAwardValue(
  state: GameState,
  playerId: string,
  awardId: string,
): number {
  const player = state.players.find((p) => p.id === playerId);
  if (!player) return 0;

  switch (awardId) {
    case 'landlord':
      return state.spaces.filter((s) => s.tile && s.tile.ownerId === playerId).length;
    case 'scientist':
      return countPlayerTags(state, playerId, 'science', { includeWild: false });
    case 'banker':
      return player.production.megacredits;
    case 'thermalist':
      return player.stock.heat;
    case 'miner':
      return player.stock.steel + player.stock.titanium;
    default:
      return 0;
  }
}

export function getNextAwardCost(state: GameState): number | null {
  const funded = state.awards.filter((a) => a.fundedBy !== null).length;
  if (funded >= 3) return null;
  if (funded === 0) return 8;
  if (funded === 1) return 14;
  return 20;
}

export function computeCardVp(state: GameState, playerId: string, cardId: string): number {
  const player = state.players.find((p) => p.id === playerId);
  if (!player) return 0;
  const card = getCardOrThrow(cardId);
  const vp = card.vp;
  if (vp === undefined) return 0;
  if (typeof vp === 'number') return vp;

  if (vp.kind === 'perResourceOnSelf') {
    const held = player.cardResources[cardId] ?? 0;
    if (vp.minResourcesForFlat) {
      return held >= vp.minResourcesForFlat.min ? vp.minResourcesForFlat.vp : 0;
    }
    return Math.floor((held * vp.multiplier) / (vp.divisor ?? 1));
  }
  if (vp.kind === 'perTag') {
    const count = countPlayerTags(state, playerId, vp.tag, { includeWild: false });
    return Math.floor(count / (vp.divisor ?? 1));
  }
  if (vp.kind === 'perAdjacentTile') {
    const space = state.spaces.find((s) => s.tile?.kind === cardId && s.tile.ownerId === playerId);
    if (!space) return 0;
    const adj = getNeighbors(state, space).filter((n) => {
      if (!n.tile) return false;
      if (vp.tile === 'city') return isCityTileKind(n.tile.kind);
      return n.tile.kind === vp.tile;
    }).length;
    return adj * vp.multiplier;
  }
  if (vp.kind === 'perCityInPlay') {
    return Math.floor(countAllCities(state) / (vp.divisor ?? 1));
  }
  return 0;
}

export function computeFinalScores(state: GameState): FinalScoreBreakdown[] {
  const awardPoints = new Map<string, number>();
  for (const p of state.players) awardPoints.set(p.id, 0);

  if (!state.options.soloMode && state.players.length >= 2) {
    for (const award of state.awards) {
      if (!award.fundedBy) continue;
      const scored = state.players
        .map((p) => ({ id: p.id, val: evaluateAwardValue(state, p.id, award.id) }))
        .sort((a, b) => b.val - a.val);

      const topVal = scored[0].val;
      const firstPlace = scored.filter((s) => s.val === topVal);
      for (const w of firstPlace) {
        awardPoints.set(w.id, (awardPoints.get(w.id) ?? 0) + 5);
      }

      if (state.players.length >= 3 && firstPlace.length === 1) {
        const remaining = scored.filter((s) => s.val < topVal);
        if (remaining.length > 0) {
          const secondVal = remaining[0].val;
          const secondPlace = remaining.filter((s) => s.val === secondVal);
          for (const runner of secondPlace) {
            awardPoints.set(runner.id, (awardPoints.get(runner.id) ?? 0) + 2);
          }
        }
      }
    }
  }

  const breakdowns: FinalScoreBreakdown[] = state.players.map((player) => {
    const milestones =
      state.milestones.filter((m) => m.claimedBy === player.id).length * 5;
    const awards = awardPoints.get(player.id) ?? 0;

    const greeneries = state.spaces.filter(
      (s) => s.tile?.ownerId === player.id && s.tile.kind === 'greenery',
    ).length;

    let cities = 0;
    for (const s of state.spaces) {
      if (s.tile?.ownerId === player.id && isCityTileKind(s.tile.kind)) {
        cities += getNeighbors(state, s).filter((n) => n.tile?.kind === 'greenery').length;
      }
    }

    let cards = 0;
    if (player.corporationId) cards += computeCardVp(state, player.id, player.corporationId);
    for (const cid of player.tableau) cards += computeCardVp(state, player.id, cid);
    for (const eid of player.playedEvents) cards += computeCardVp(state, player.id, eid);

    const total = player.tr + milestones + awards + greeneries + cities + cards;
    return {
      playerId: player.id,
      name: player.name,
      color: player.color,
      tr: player.tr,
      milestones,
      awards,
      greeneries,
      cities,
      cards,
      total,
      megacredits: player.stock.megacredits,
      rank: 1,
    };
  });

  breakdowns.sort((a, b) => b.total - a.total || b.megacredits - a.megacredits);
  breakdowns.forEach((b, idx) => {
    if (
      idx > 0 &&
      b.total === breakdowns[idx - 1].total &&
      b.megacredits === breakdowns[idx - 1].megacredits
    ) {
      b.rank = breakdowns[idx - 1].rank;
    } else {
      b.rank = idx + 1;
    }
  });

  return breakdowns;
}
