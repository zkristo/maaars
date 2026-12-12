import React, { useEffect, useRef, useState } from 'react';
import { PlayerCommand, PlayerView } from '@maaars/engine';
import { LocalTransport } from '@maaars/multiplayer';
import {
  FastForward,
  Home,
  Layers,
  MoreHorizontal,
  ScrollText,
  SkipForward,
  Users,
} from 'lucide-react';
import { useTabletopUiStore } from '../store/useTabletopUiStore';
import { PLAYER_COLOR_HEX } from './ResourceIcons';

export const TabletopCornerMenu: React.FC<{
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
  const [menuOpen, setMenuOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const {
    handOpen,
    inspectedPlayerId,
    toggleHand,
    setInspectedPlayerId,
    setShowLog,
  } = useTabletopUiStore();

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [menuOpen]);

  useEffect(() => {
    if (handOpen) {
      setMenuOpen(false);
    }
  }, [handOpen]);

  if (handOpen) return null;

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
    <div
      ref={containerRef}
      style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
      className="fixed bottom-3 right-3 z-20 flex flex-col items-end gap-2"
    >
      {menuOpen && (
        <div
          data-testid="tabletop-corner-menu"
          role="menu"
          aria-label="Game Menu"
          className="flex w-56 flex-col gap-1.5 rounded-xl border border-zinc-700/80 bg-zinc-950/95 p-2 shadow-2xl backdrop-blur-md"
        >
          {canEndTurn && viewer && (
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                onCommand({ type: 'END_TURN', playerId: viewer.id });
              }}
              className="flex items-center justify-between rounded-lg border border-sky-400/70 bg-sky-600 px-2.5 py-1.5 text-xs font-extrabold text-white hover:bg-sky-500"
            >
              <span className="flex items-center gap-1.5">
                <SkipForward className="h-3.5 w-3.5" />
                End Turn
              </span>
            </button>
          )}

          {canPassGen && viewer && (
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                onCommand({ type: 'PASS_GENERATION', playerId: viewer.id });
              }}
              className="flex items-center justify-between rounded-lg border border-amber-500/60 bg-amber-950/90 px-2.5 py-1.5 text-xs font-extrabold text-amber-200 hover:border-amber-400"
            >
              <span className="flex items-center gap-1.5">
                <FastForward className="h-3.5 w-3.5" />
                Pass Generation
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              toggleHand();
            }}
            className="flex items-center justify-between rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs font-bold text-zinc-100 hover:border-amber-400"
          >
            <span className="flex items-center gap-1.5">
              <Layers className="h-3.5 w-3.5 text-amber-300" />
              Hand ({handCount})
            </span>
          </button>

          <div className="my-0.5 border-t border-zinc-800 pt-1.5">
            <div className="flex flex-wrap gap-1">
              {view.players.map((p, idx) => {
                const palette = PLAYER_COLOR_HEX[p.color];
                const isActive = idx === view.activePlayerIndex && view.phase !== 'GAME_OVER';
                const isInspected = p.id === inspectedId;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setInspectedPlayerId(p.id);
                      setMenuOpen(false);
                    }}
                    title={`View ${p.name}'s Player Mat & Played Cards (TR ${p.tr})`}
                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-bold transition ${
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
                    <span className="max-w-[70px] truncate">{p.name}</span>
                    <span className="font-mono text-[9.5px] text-zinc-400">{p.tr}</span>
                    {p.passedThisGen && (
                      <span className="rounded bg-zinc-700 px-1 text-[8.5px] text-zinc-300">
                        P
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {isPassAndPlay && localTransport && (
            <button
              type="button"
              onClick={() => {
                localTransport.setViewerSeat(activePlayer.id);
                setMenuOpen(false);
              }}
              className="flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-950/60 px-2.5 py-1.5 text-xs font-bold text-sky-200 hover:border-sky-400"
            >
              <Users className="h-3.5 w-3.5" />
              <span>Seat: {viewer?.name}</span>
            </button>
          )}

          <div className="flex items-center gap-1.5 border-t border-zinc-800 pt-1.5">
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                setShowLog(true);
              }}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-2 py-1.5 text-xs font-semibold text-zinc-200 hover:border-amber-400"
            >
              <ScrollText className="h-3.5 w-3.5" />
              <span>Mission Log</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                onLeaveToMenu();
              }}
              className="flex items-center justify-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs font-semibold text-zinc-200 hover:border-red-400"
            >
              <Home className="h-3.5 w-3.5" />
              <span>Home</span>
            </button>
          </div>
        </div>
      )}

      <button
        type="button"
        data-testid="tabletop-corner-menu-btn"
        aria-label="Game Menu"
        aria-expanded={menuOpen}
        onClick={() => setMenuOpen((o) => !o)}
        className="flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-zinc-950/55 text-zinc-300/75 opacity-70 shadow-lg backdrop-blur-sm transition hover:opacity-100 hover:border-amber-400/60"
      >
        <MoreHorizontal className="h-4 w-4" />
      </button>
    </div>
  );
};
