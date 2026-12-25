import { THARSIS_BOARD } from '@maaars/cards';
import { evaluateAwardValue, PlayerView } from '@maaars/engine';
import { viewToQueryState } from './viewHelpers';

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

export interface BoardScoringHighlights {
  ownedHexIds: string[];
  wonMilestones: WonMilestoneInfo[];
  wonAwards: WonAwardInfo[];
}

/**
 * Everything the inspected player has on the board at the end of the game: owned tiles,
 * claimed milestones, and won awards.
 */
export function computeBoardScoringHighlights(
  view: PlayerView,
  inspectedPlayerId: string,
): BoardScoringHighlights {
  const queryState = viewToQueryState(view);
  const ownedHexIds = view.spaces
    .filter((s) => s.tile?.ownerId === inspectedPlayerId)
    .map((s) => s.id);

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

  return { ownedHexIds, wonMilestones, wonAwards };
}
