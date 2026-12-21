import React, { useRef } from 'react';
import { computeFinalScores, PlayerView } from '@maaars/engine';
import { Trophy, Undo2 } from 'lucide-react';
import { useTabletopUiStore } from '../store/useTabletopUiStore';
import { AWARDS_CAMERA, MILESTONES_CAMERA } from '../utils/boardGeometry';
import { computeBoardScoringHighlights } from '../utils/finalScoringHelpers';
import { viewToQueryState } from '../utils/viewHelpers';
import { PLAYER_COLOR_HEX } from './ResourceIcons';

export const FinalScoringBar: React.FC<{
  view: PlayerView;
  inspectedPlayerId: string;
  onSelectPlayer: (id: string) => void;
  onUndo?: () => void;
  undoLabel?: string | null;
  onLeaveToMenu: () => void;
}> = ({ view, inspectedPlayerId, onSelectPlayer, onUndo, undoLabel, onLeaveToMenu }) => {
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const requestBoardZoomTo = useTabletopUiStore((s) => s.requestBoardZoomTo);
  const requestBoardZoomReset = useTabletopUiStore((s) => s.requestBoardZoomReset);
  const setExpandedPlayedGroup = useTabletopUiStore((s) => s.setExpandedPlayedGroup);

  const allScores = view.finalScores ?? computeFinalScores(viewToQueryState(view));
  const rawIdx = view.players.findIndex((p) => p.id === inspectedPlayerId);
  const activeIdx = rawIdx >= 0 ? rawIdx : 0;
  const inspected = view.players[activeIdx];
  if (!inspected) return null;

  const highlights = computeBoardScoringHighlights(view, inspected.id);
  const score = highlights.score;
  if (!score) return null;

  const cycleBy = (delta: number) => {
    const nextIdx = activeIdx + delta;
    if (nextIdx >= 0 && nextIdx < view.players.length) {
      onSelectPlayer(view.players[nextIdx].id);
    }
  };

  const handleSwipeEnd = (endX: number, endY: number) => {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (!start || view.players.length <= 1) return;
    const dx = endX - start.x;
    const dy = endY - start.y;
    if (Math.abs(dx) < 38 || Math.abs(dx) < Math.abs(dy) * 1.15) return;
    cycleBy(dx < 0 ? 1 : -1);
  };

  const milestoneNames = highlights.wonMilestones.map((m) => m.name).join(', ');
  const awardNames = highlights.wonAwards
    .map((a) => `${a.name} ${a.place === 1 ? '1st' : '2nd'}`)
    .join(', ');

  return (
    <section
      data-testid="final-scoring-bar"
      aria-label="Final Scoring"
      onTouchStart={(e) => {
        if (e.touches.length === 1) {
          swipeStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
        }
      }}
      onTouchEnd={(e) => {
        const t = e.changedTouches[0];
        if (t) handleSwipeEnd(t.clientX, t.clientY);
      }}
      onMouseDown={(e) => {
        if (e.button === 0) swipeStartRef.current = { x: e.clientX, y: e.clientY };
      }}
      onMouseUp={(e) => handleSwipeEnd(e.clientX, e.clientY)}
      className="z-20 flex w-full shrink-0 flex-col gap-1.5 border-y border-amber-500/45 bg-zinc-950/98 px-2 py-1.5 shadow-[0_6px_22px_rgba(0,0,0,0.75)]"
    >
      {/* Row 1: Player Tabs (seat order matches PlayerMatPager) + Actions */}
      <div className="flex items-center justify-between gap-2">
        <div className="thin-scroll flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
          {view.players.map((p) => {
            const pScore = allScores.find((s) => s.playerId === p.id);
            const isSelected = p.id === inspected.id;
            const swatch = PLAYER_COLOR_HEX[p.color];
            return (
              <button
                key={p.id}
                type="button"
                data-testid={`score-player-tab-${p.id}`}
                onClick={() => onSelectPlayer(p.id)}
                className={`flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-display text-[10px] font-bold transition ${
                  isSelected
                    ? 'border-amber-300 bg-amber-500/20 text-amber-100 shadow-[0_0_12px_rgba(251,191,36,0.28)]'
                    : 'border-zinc-700/80 bg-zinc-900/90 text-zinc-400 hover:border-zinc-500 hover:text-zinc-200'
                }`}
              >
                <span
                  style={{ backgroundColor: swatch.bg }}
                  className="h-2.5 w-2.5 shrink-0 rounded-sm border border-white/50"
                />
                <span className="max-w-[78px] truncate">{p.name}</span>
                {pScore?.rank === 1 && !view.options.soloMode && (
                  <Trophy className="h-3 w-3 shrink-0 text-amber-300" />
                )}
                <span className="font-mono text-[10px] font-black text-amber-300">
                  {pScore?.total ?? 0}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {onUndo && (
            <button
              type="button"
              data-testid="modal-undo-btn"
              aria-label={undoLabel ? `Undo ${undoLabel}` : 'Undo'}
              title={undoLabel ? `Undo: ${undoLabel}` : 'Undo last action'}
              onClick={onUndo}
              className="flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800 px-2 py-1 font-display text-[10px] font-bold uppercase text-zinc-200 hover:border-amber-400 hover:text-white"
            >
              <Undo2 className="h-3 w-3" />
              <span>Undo</span>
            </button>
          )}
          <button
            type="button"
            onClick={onLeaveToMenu}
            className="rounded-lg bg-amber-500 px-2.5 py-1 font-display text-[10px] font-black uppercase text-zinc-950 hover:bg-amber-400"
          >
            Back to Launchpad
          </button>
        </div>
      </div>

      {/* Row 2: Active Player Summary + Interactive What-You-Won Pills */}
      <div className="flex flex-wrap items-center gap-1.5">
        <div className="flex shrink-0 items-baseline gap-1.5 rounded-lg border border-amber-400/50 bg-amber-950/35 px-2 py-0.5">
          <span className="font-display text-[10px] font-black uppercase tracking-wide text-amber-300">
            {view.options.soloMode
              ? view.soloWon
                ? 'Solo Victory'
                : 'Solo Defeat'
              : score.rank === 1
                ? '#1 Winner'
                : `#${score.rank}`}
          </span>
          <span className="font-display text-xs font-black text-white">{score.total} VP</span>
          <span className="font-mono text-[10px] text-zinc-400">{score.megacredits} M€</span>
        </div>

        <button
          type="button"
          onClick={requestBoardZoomReset}
          className="rounded-md border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 font-mono text-[10px] font-bold text-zinc-200 hover:border-amber-300"
        >
          TR +{score.tr}
        </button>

        <button
          type="button"
          onClick={requestBoardZoomReset}
          className="rounded-md border border-emerald-700/70 bg-emerald-950/50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-200 hover:border-emerald-400"
        >
          Greeneries +{score.greeneries}
        </button>

        <button
          type="button"
          onClick={requestBoardZoomReset}
          className="rounded-md border border-sky-700/70 bg-sky-950/50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-sky-200 hover:border-sky-400"
        >
          Cities +{score.cities}
        </button>

        {!view.options.soloMode && (
          <button
            type="button"
            onClick={() => requestBoardZoomTo(MILESTONES_CAMERA)}
            className="rounded-md border border-amber-600/70 bg-amber-950/45 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-200 hover:border-amber-300"
          >
            Milestones +{score.milestones}
            {milestoneNames ? ` · ${milestoneNames}` : ''}
          </button>
        )}

        {!view.options.soloMode && (
          <button
            type="button"
            onClick={() => requestBoardZoomTo(AWARDS_CAMERA)}
            className="rounded-md border border-purple-600/70 bg-purple-950/45 px-1.5 py-0.5 font-mono text-[10px] font-bold text-purple-200 hover:border-purple-300"
          >
            Awards +{score.awards}
            {awardNames ? ` · ${awardNames}` : ''}
          </button>
        )}

        <button
          type="button"
          data-testid="score-open-cards-btn"
          disabled={highlights.scoringCards.length === 0}
          onClick={() =>
            setExpandedPlayedGroup({ playerId: inspected.id, groupId: 'scoring' })
          }
          className="rounded-md border border-amber-400/70 bg-zinc-900 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-200 hover:bg-amber-950/50 disabled:opacity-50"
        >
          Cards {score.cards >= 0 ? `+${score.cards}` : score.cards}
        </button>
      </div>
    </section>
  );
};
