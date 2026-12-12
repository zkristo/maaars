import React from 'react';
import { PlayerCommand, PlayerView } from '@maaars/engine';
import { LocalTransport } from '@maaars/multiplayer';
import {
  ChevronUp,
  FastForward,
  Home,
  Layers,
  Maximize2,
  Minimize2,
  ScrollText,
  SkipForward,
  Users,
} from 'lucide-react';
import { useTabletopUiStore } from '../store/useTabletopUiStore';
import { PLAYER_COLOR_HEX } from './ResourceIcons';

export const TabletopBottomBar: React.FC<{
  view: PlayerView;
  canAct: boolean;
  isPassAndPlay?: boolean;
  localTransport: LocalTransport | null;
  onCommand: (cmd: PlayerCommand) => void;
  onLeaveToMenu: () => void;
}> = ({
  view,
  canAct,
  isPassAndPlay = false,
  localTransport,
  onCommand,
  onLeaveToMenu,
}) => {
  const {
    handOpen,
    inspectedPlayerId,
    wideMode,
    toggleHand,
    setInspectedPlayerId,
    setShowLog,
    toggleWideMode,
  } = useTabletopUiStore();

  const viewer = view.players.find((p) => p.id === view.viewerId);
  const activePlayer = view.players[view.activePlayerIndex];
  const inspectedId = inspectedPlayerId || viewer?.id || view.players[0].id;
  const handCount = view.viewerPrivate?.hand.length ?? 0;

  const canEndTurn = Boolean(
    canAct &&
      viewer &&
      !view.pendingPrompt &&
      view.phase === 'ACTION_PHASE' &&
      !view.options.soloMode &&
      view.actionsTakenThisTurn >= 1,
  );

  const canPassGen = Boolean(
    canAct &&
      viewer &&
      !view.pendingPrompt &&
      view.phase === 'ACTION_PHASE' &&
      (view.options.soloMode || view.actionsTakenThisTurn === 0),
  );

  return (
    <nav
      data-testid="tabletop-bottom-bar"
      aria-label="Tabletop Controls"
      className="flex h-9 shrink-0 items-center justify-between gap-2 border-t border-zinc-800/90 bg-zinc-950/98 px-2 pb-safe"
    >
      <button
        type="button"
        data-testid="mobile-tab-hand"
        onClick={toggleHand}
        className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-bold transition ${
          handOpen
            ? 'border-amber-400 bg-amber-500/20 text-amber-200'
            : 'border-zinc-800 bg-zinc-900 text-zinc-200 hover:border-amber-400'
        }`}
      >
        <ChevronUp className="h-3.5 w-3.5 text-amber-300" />
        <Layers className="h-3 w-3" />
        <span>Hand</span>
        <span className="rounded bg-zinc-800 px-1 font-mono text-[10px] text-zinc-200">
          {handCount}
        </span>
      </button>

      <div
        style={{ touchAction: 'pan-x' }}
        className="thin-scroll flex min-w-0 items-center gap-1 overflow-x-auto"
      >
        {view.players.map((p, idx) => {
          const palette = PLAYER_COLOR_HEX[p.color];
          const isActive = idx === view.activePlayerIndex && view.phase !== 'GAME_OVER';
          const isInspected = p.id === inspectedId;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => setInspectedPlayerId(p.id)}
              title={`View ${p.name}'s Player Mat & Played Cards (TR ${p.tr})`}
              className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-bold transition ${
                isInspected
                  ? 'border-amber-400 bg-amber-500/15 text-amber-100'
                  : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-600'
              }`}
            >
              <span
                style={{
                  background: `linear-gradient(135deg, ${palette.light} 0%, ${palette.glass} 48%, ${palette.shadow} 100%)`,
                  borderColor: palette.edge,
                }}
                className={`h-2.5 w-2.5 rounded-[3px] border ${
                  isActive ? 'ring-2 ring-amber-400 animate-pulse' : ''
                }`}
              />
              <span className="max-w-[56px] truncate">{p.name}</span>
              {p.passedThisGen && (
                <span className="rounded bg-zinc-700 px-1 text-[8.5px] text-zinc-300">P</span>
              )}
            </button>
          );
        })}

        {isPassAndPlay && localTransport && (
          <button
            type="button"
            onClick={() => localTransport.setViewerSeat(activePlayer.id)}
            title="Switch Pass & Play active seat"
            className="inline-flex shrink-0 items-center gap-1 rounded border border-sky-500/40 bg-sky-950/60 px-1.5 py-0.5 text-[10px] font-bold text-sky-200 hover:border-sky-400"
          >
            <Users className="h-3 w-3" />
            <span className="hidden md:inline">{viewer?.name}</span>
          </button>
        )}

        {canEndTurn && viewer && (
          <button
            type="button"
            onClick={() => onCommand({ type: 'END_TURN', playerId: viewer.id })}
            className="inline-flex shrink-0 items-center gap-1 rounded border border-sky-400/70 bg-sky-600 px-2 py-0.5 text-[10.5px] font-extrabold text-white hover:bg-sky-500"
          >
            <SkipForward className="h-3 w-3" />
            End
          </button>
        )}

        {canPassGen && viewer && (
          <button
            type="button"
            onClick={() => onCommand({ type: 'PASS_GENERATION', playerId: viewer.id })}
            className="inline-flex shrink-0 items-center gap-1 rounded border border-amber-500/60 bg-amber-950/90 px-2 py-0.5 text-[10.5px] font-extrabold text-amber-200 hover:border-amber-400"
          >
            <FastForward className="h-3 w-3" />
            Pass
          </button>
        )}

        <button
          type="button"
          onClick={toggleWideMode}
          title={wideMode ? 'Fit Map & Player Mat in one screen' : 'Expand desktop board width'}
          className="hidden shrink-0 items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-[10.5px] font-semibold text-zinc-300 hover:border-amber-400 lg:inline-flex"
        >
          {wideMode ? <Minimize2 className="h-3 w-3" /> : <Maximize2 className="h-3 w-3" />}
          <span>{wideMode ? 'Fit' : 'Wide'}</span>
        </button>

        <button
          type="button"
          onClick={() => setShowLog((v) => !v)}
          aria-label="Mission Log"
          className="inline-flex shrink-0 items-center rounded border border-zinc-800 bg-zinc-900 p-1 text-zinc-300 hover:border-amber-400"
        >
          <ScrollText className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={onLeaveToMenu}
          aria-label="Leave to menu"
          className="inline-flex shrink-0 items-center rounded border border-zinc-800 bg-zinc-900 p-1 text-zinc-300 hover:border-red-400"
        >
          <Home className="h-3.5 w-3.5" />
        </button>
      </div>
    </nav>
  );
};
