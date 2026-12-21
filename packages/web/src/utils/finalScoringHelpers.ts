import { CardDef, CARDS_BY_ID, getCardOrThrow, THARSIS_BOARD } from '@maaars/cards';
import {
  computeCardVp,
  computeFinalScores,
  evaluateAwardValue,
  FinalScoreBreakdown,
  getNeighbors,
  isCityTileKind,
  PlayerView,
} from '@maaars/engine';
import { viewToQueryState } from './viewHelpers';

export interface HexScoringHighlight {
  role: 'ownedGreenery' | 'ownedCity' | 'ownedSpecial';
  boardVp: number;
  cardVp: number;
}

export interface WonMilestoneInfo {
  id: string;
  name: string;
  vp: 5;
}

export interface WonAwardInfo {
  id: string;
  name: string;
  place: 1 | 2;
  vp: 5 | 2;
  value: number;
}

export interface ScoringCardInfo {
  card: CardDef;
  vp: number;
}

export interface BoardScoringHighlights {
  score: FinalScoreBreakdown | null;
  hexHighlights: Record<string, HexScoringHighlight>;
  supportingHexIds: Set<string>;
  cityLinks: Array<{ fromId: string; toId: string }>;
  wonMilestones: WonMilestoneInfo[];
  wonAwards: WonAwardInfo[];
  cardVpById: Record<string, number>;
  scoringCards: ScoringCardInfo[];
}

/**
 * Compute all board hex highlights, adjacency links, won milestones/awards, and per-card
 * VP values for an inspected player during final scoring (`GAME_OVER`).
 */
export function computeBoardScoringHighlights(
  view: PlayerView,
  inspectedPlayerId: string,
): BoardScoringHighlights {
  const queryState = viewToQueryState(view);
  const allScores = view.finalScores ?? computeFinalScores(queryState);
  const score = allScores.find((s) => s.playerId === inspectedPlayerId) ?? null;

  const hexHighlights: Record<string, HexScoringHighlight> = {};
  const supportingHexIds = new Set<string>();
  const cityLinks: Array<{ fromId: string; toId: string }> = [];

  for (const hex of view.spaces) {
    if (!hex.tile || hex.tile.ownerId !== inspectedPlayerId) continue;

    if (hex.tile.kind === 'greenery') {
      hexHighlights[hex.id] = { role: 'ownedGreenery', boardVp: 1, cardVp: 0 };
      continue;
    }

    if (isCityTileKind(hex.tile.kind)) {
      const neighbors = getNeighbors(queryState, hex);
      const adjGreeneries = neighbors.filter((n) => n.tile?.kind === 'greenery');
      for (const g of adjGreeneries) {
        supportingHexIds.add(g.id);
        cityLinks.push({ fromId: hex.id, toId: g.id });
      }
      let cardVp = 0;
      if (hex.tile.kind === 'capital') {
        cardVp = computeCardVp(queryState, inspectedPlayerId, 'capital');
        for (const n of neighbors) {
          if (n.tile?.kind === 'ocean') {
            supportingHexIds.add(n.id);
          }
        }
      }
      hexHighlights[hex.id] = {
        role: 'ownedCity',
        boardVp: adjGreeneries.length,
        cardVp,
      };
      continue;
    }

    const tileCard = CARDS_BY_ID[hex.tile.kind];
    const cardVp = tileCard ? computeCardVp(queryState, inspectedPlayerId, hex.tile.kind) : 0;
    if (tileCard?.vp && typeof tileCard.vp === 'object' && tileCard.vp.kind === 'perAdjacentTile') {
      const targetTile = tileCard.vp.tile;
      for (const n of getNeighbors(queryState, hex)) {
        if (!n.tile) continue;
        const matches =
          targetTile === 'city' ? isCityTileKind(n.tile.kind) : n.tile.kind === targetTile;
        if (matches) {
          supportingHexIds.add(n.id);
        }
      }
    }
    hexHighlights[hex.id] = {
      role: 'ownedSpecial',
      boardVp: 0,
      cardVp,
    };
  }

  const wonMilestones: WonMilestoneInfo[] = view.options.soloMode
    ? []
    : view.milestones
        .filter((m) => m.claimedBy === inspectedPlayerId)
        .map((m) => {
          const def = THARSIS_BOARD.milestones.find((d) => d.id === m.id);
          return { id: m.id, name: def?.name ?? m.id, vp: 5 as const };
        });

  const wonAwards: WonAwardInfo[] = [];
  if (!view.options.soloMode && view.players.length >= 2) {
    for (const award of view.awards) {
      if (!award.fundedBy) continue;
      const def = THARSIS_BOARD.awards.find((a) => a.id === award.id);
      const scored = view.players
        .map((p) => ({ id: p.id, val: evaluateAwardValue(queryState, p.id, award.id) }))
        .sort((a, b) => b.val - a.val);
      const topVal = scored[0].val;
      const firstPlace = scored.filter((s) => s.val === topVal);
      const myEntry = scored.find((s) => s.id === inspectedPlayerId);
      if (!myEntry) continue;

      if (firstPlace.some((s) => s.id === inspectedPlayerId)) {
        wonAwards.push({
          id: award.id,
          name: def?.name ?? award.id,
          place: 1,
          vp: 5,
          value: myEntry.val,
        });
      } else if (view.players.length >= 3 && firstPlace.length === 1) {
        const remaining = scored.filter((s) => s.val < topVal);
        if (remaining.length > 0) {
          const secondVal = remaining[0].val;
          if (myEntry.val === secondVal) {
            wonAwards.push({
              id: award.id,
              name: def?.name ?? award.id,
              place: 2,
              vp: 2,
              value: myEntry.val,
            });
          }
        }
      }
    }
  }

  const player = view.players.find((p) => p.id === inspectedPlayerId);
  const cardVpById: Record<string, number> = {};
  const scoringCards: ScoringCardInfo[] = [];
  if (player) {
    const ownedCardIds = [
      ...(player.corporationId ? [player.corporationId] : []),
      ...player.tableau,
      ...player.playedEvents,
    ];
    for (const id of ownedCardIds) {
      const vp = computeCardVp(queryState, inspectedPlayerId, id);
      cardVpById[id] = vp;
      if (vp !== 0) {
        scoringCards.push({ card: getCardOrThrow(id), vp });
      }
    }
    scoringCards.sort((a, b) => b.vp - a.vp || a.card.name.localeCompare(b.card.name));
  }

  return {
    score,
    hexHighlights,
    supportingHexIds,
    cityLinks,
    wonMilestones,
    wonAwards,
    cardVpById,
    scoringCards,
  };
}
