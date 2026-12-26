import React from 'react';
import { computeFinalScores, PlayerView } from '@maaars/engine';
import { Trophy, Undo2 } from 'lucide-react';
import { viewToQueryState } from '../utils/viewHelpers';
import { PLAYER_COLOR_HEX } from './ResourceIcons';

/**
 * The edge of the table below the cards. Undo always sits on the left, whatever else is open,
 * so nothing has to float over the player mat.
 */
export const TableRail: React.FC<{
  canUndo: boolean;
  undoLabel: string | null;
  onUndo: () => void;
  children?: React.ReactNode;
}> = ({ canUndo, undoLabel, onUndo, children }) => (
  <footer
    data-testid="table-rail"
    className="flex w-full shrink-0 items-center gap-2 border-t border-zinc-800 bg-zinc-950 px-2 pb-safe"
  >
    <button
      type="button"
      data-testid="undo-action-btn"
      disabled={!canUndo}
      aria-label={undoLabel ? `Undo ${undoLabel}` : 'Undo'}
      title={undoLabel ? `Undo: ${undoLabel}` : 'Undo last action'}
      onClick={onUndo}
      className="my-1 flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-3 font-display text-xs font-black uppercase tracking-wide text-zinc-100 transition hover:bg-zinc-800 disabled:text-zinc-600 disabled:hover:bg-transparent"
    >
      <Undo2 className="h-4 w-4" />
      <span>Undo</span>
    </button>
    <div className="flex min-w-0 flex-1 items-center justify-end gap-2 max-[400px]:gap-1">
      {children}
    </div>
  </footer>
);

export const FinalTotals: React.FC<{
  view: PlayerView;
  inspectedPlayerId: string;
  onSelectPlayer: (id: string) => void;
}> = ({ view, inspectedPlayerId, onSelectPlayer }) => {
  const scores = view.finalScores ?? computeFinalScores(viewToQueryState(view));
  return (
    <div
      data-testid="final-totals"
      className="thin-scroll flex min-w-0 flex-1 items-center gap-1 overflow-x-auto [justify-content:safe_center]"
    >
      {view.players.map((p) => {
        const score = scores.find((s) => s.playerId === p.id);
        const won = view.options.soloMode ? view.soloWon : score?.rank === 1;
        return (
          <button
            key={p.id}
            type="button"
            data-testid={`score-player-tab-${p.id}`}
            aria-label={`${p.name}: ${score?.total ?? 0} points${won ? ', winner' : ''}`}
            aria-pressed={p.id === inspectedPlayerId}
            onClick={() => onSelectPlayer(p.id)}
            className={`flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-2 font-display text-sm font-black max-[400px]:px-1.5 ${
              p.id === inspectedPlayerId ? 'bg-zinc-800 text-white' : 'text-zinc-400'
            }`}
          >
            <span
              style={{ backgroundColor: PLAYER_COLOR_HEX[p.color].bg }}
              className="h-3 w-3 shrink-0 rounded-sm border border-white/50"
            />
            <span>{score?.total ?? 0}</span>
            {won && <Trophy className="h-3.5 w-3.5 text-amber-300" />}
          </button>
        );
      })}
    </div>
  );
};
