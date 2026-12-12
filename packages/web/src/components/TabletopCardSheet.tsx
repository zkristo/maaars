import React, { useEffect, useRef, useState } from 'react';
import { CardDef, getCardOrThrow } from '@maaars/cards';
import {
  canPlayProjectCard,
  PlayerCommand,
  PlayerView,
} from '@maaars/engine';
import {
  ChevronDown,
  FastForward,
  Home,
  Layers,
  LayoutGrid,
  Maximize2,
  Minimize2,
  ScrollText,
  SkipForward,
  Users,
} from 'lucide-react';
import { LocalTransport } from '@maaars/multiplayer';
import { DrawerTab, useTabletopUiStore } from '../store/useTabletopUiStore';
import { viewToQueryState } from '../utils/viewHelpers';
import { CardView } from './CardView';
import { MobileCardPane } from './MobileCardPane';
import { PLAYER_COLOR_HEX } from './ResourceIcons';

interface SheetGestureState {
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  startTime: number;
  startedOnHandle: boolean;
  axis: 'pending' | 'vertical' | 'horizontal';
}

export const TabletopCardSheet: React.FC<{
  view: PlayerView;
  canAct: boolean;
  isPassAndPlay?: boolean;
  localTransport: LocalTransport | null;
  onInspectCard: (card: CardDef) => void;
  onCommand: (cmd: PlayerCommand) => void;
  onLeaveToMenu: () => void;
}> = ({
  view,
  canAct,
  isPassAndPlay = false,
  localTransport,
  onInspectCard,
  onCommand,
  onLeaveToMenu,
}) => {
  const {
    activeDrawer,
    inspectedPlayerId,
    selectedHandCardId,
    wideMode,
    setActiveDrawer,
    toggleDrawer,
    setInspectedPlayerId,
    setSelectedHandCardId,
    setShowLog,
    toggleWideMode,
  } = useTabletopUiStore();

  const [dragOffsetY, setDragOffsetY] = useState(0);
  const [dragging, setDragging] = useState(false);

  const sheetRef = useRef<HTMLElement | null>(null);
  const headerRef = useRef<HTMLDivElement | null>(null);
  const cardListScrollRef = useRef<HTMLDivElement | null>(null);
  const gestureRef = useRef<SheetGestureState | null>(null);
  const activeDrawerRef = useRef<DrawerTab>(activeDrawer);
  activeDrawerRef.current = activeDrawer;

  useEffect(() => {
    const sheet = sheetRef.current;
    if (!sheet) return;

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) {
        gestureRef.current = null;
        return;
      }
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'SELECT')) {
        gestureRef.current = null;
        return;
      }
      const t = e.touches[0];
      gestureRef.current = {
        startX: t.clientX,
        startY: t.clientY,
        lastX: t.clientX,
        lastY: t.clientY,
        startTime: performance.now(),
        startedOnHandle: Boolean(headerRef.current?.contains(e.target as Node)),
        axis: 'pending',
      };
    };

    const onTouchMove = (e: TouchEvent) => {
      const g = gestureRef.current;
      if (!g || e.touches.length !== 1) return;
      const t = e.touches[0];
      const dx = t.clientX - g.startX;
      const dy = t.clientY - g.startY;
      g.lastX = t.clientX;
      g.lastY = t.clientY;

      if (g.axis === 'pending') {
        if (Math.hypot(dx, dy) < 6) return;
        if (Math.abs(dx) > Math.abs(dy) * 1.15) {
          g.axis = 'horizontal';
          return;
        }
        g.axis = 'vertical';
      }

      if (activeDrawerRef.current === 'none') {
        e.preventDefault();
        setDragging(true);
        setDragOffsetY(Math.max(-160, Math.min(24, dy)));
        return;
      }

      const listScrollTop = cardListScrollRef.current?.scrollTop ?? 0;
      const canPullSheetDown = g.startedOnHandle || (listScrollTop <= 1 && dy > 0);
      if (g.startedOnHandle || canPullSheetDown) {
        e.preventDefault();
        if (dy > 0) {
          setDragging(true);
          setDragOffsetY(dy);
        }
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      const g = gestureRef.current;
      gestureRef.current = null;
      if (!g || g.axis !== 'vertical') {
        setDragging(false);
        setDragOffsetY(0);
        return;
      }

      const t = e.changedTouches[0];
      const endX = t ? t.clientX : g.lastX;
      const endY = t ? t.clientY : g.lastY;
      const dy = endY - g.startY;
      const dx = endX - g.startX;
      const dt = Math.max(16, performance.now() - g.startTime);
      const vy = dy / dt;

      if (Math.abs(dy) >= Math.abs(dx)) {
        if (activeDrawerRef.current === 'none' && (dy < -24 || vy < -0.35)) {
          setActiveDrawer('hand');
        } else if (activeDrawerRef.current !== 'none' && (dy > 32 || vy > 0.35)) {
          setActiveDrawer('none');
        }
      }

      setDragging(false);
      setDragOffsetY(0);
    };

    sheet.addEventListener('touchstart', onTouchStart, { passive: false });
    sheet.addEventListener('touchmove', onTouchMove, { passive: false });
    sheet.addEventListener('touchend', onTouchEnd, { passive: false });
    sheet.addEventListener('touchcancel', onTouchEnd, { passive: false });
    return () => {
      sheet.removeEventListener('touchstart', onTouchStart);
      sheet.removeEventListener('touchmove', onTouchMove);
      sheet.removeEventListener('touchend', onTouchEnd);
      sheet.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [setActiveDrawer]);

  const queryState = viewToQueryState(view);
  const viewer = view.players.find((p) => p.id === view.viewerId);
  const activePlayer = view.players[view.activePlayerIndex];
  const inspectedId = inspectedPlayerId || viewer?.id || view.players[0].id;
  const inspectedPlayer =
    view.players.find((p) => p.id === inspectedId) ?? viewer ?? view.players[0];

  const handIds = view.viewerPrivate?.hand ?? [];
  const playedCount =
    inspectedPlayer.tableau.length + (inspectedPlayer.corporationId ? 1 : 0);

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
    <>
      {activeDrawer !== 'none' && (
        <div
          aria-hidden="true"
          onClick={() => setActiveDrawer('none')}
          className="fixed inset-0 z-20 bg-black/45 backdrop-blur-[1px]"
        />
      )}

      <section
        ref={sheetRef}
        aria-label="Card Dock"
        data-testid="bottom-card-dock"
        style={{
          transform: dragOffsetY !== 0 ? `translateY(${dragOffsetY}px)` : undefined,
        }}
        className={`fixed inset-x-0 bottom-0 z-30 flex flex-col border-t bg-zinc-950/96 shadow-[0_-10px_32px_rgba(0,0,0,0.85)] backdrop-blur-md pb-safe ${
          dragging ? 'transition-none' : 'transition-all duration-200'
        } ${
          activeDrawer !== 'none'
            ? 'h-[68dvh] max-h-[580px] border-t-2 border-amber-400/75'
            : 'border-zinc-800/90'
        }`}
      >
        {/* Drag Handle + Slim Tabletop Control Bar */}
        <div
          ref={headerRef}
          style={{ touchAction: 'none' }}
          className="flex shrink-0 flex-col border-b border-zinc-800/70 bg-zinc-950/95"
        >
          <div className="mx-auto mt-1 h-1 w-10 rounded-full bg-zinc-600/80" />
          <div className="flex items-center justify-between gap-2 px-2 py-1">
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                data-testid="mobile-tab-hand"
                onClick={() => toggleDrawer('hand')}
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-bold transition ${
                  activeDrawer === 'hand'
                    ? 'border-amber-400 bg-amber-500/15 text-amber-200'
                    : 'border-zinc-800 bg-zinc-900 text-zinc-200 hover:border-zinc-600'
                }`}
              >
                <Layers className="h-3.5 w-3.5" />
                <span>Hand</span>
                <span className="rounded bg-zinc-800 px-1 font-mono text-[10px] text-zinc-200">
                  {handIds.length}
                </span>
              </button>

              <button
                type="button"
                data-testid="mobile-tab-tableau"
                onClick={() => toggleDrawer('tableau')}
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-bold transition ${
                  activeDrawer === 'tableau'
                    ? 'border-amber-400 bg-amber-500/15 text-amber-200'
                    : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-600'
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                <span>Played</span>
                <span className="rounded bg-zinc-800 px-1 font-mono text-[10px] text-zinc-200">
                  {playedCount}
                </span>
              </button>

              {activeDrawer !== 'none' && (
                <button
                  type="button"
                  data-testid="mobile-tab-board"
                  aria-label="Collapse cards"
                  onClick={() => setActiveDrawer('none')}
                  className="inline-flex items-center rounded-md border border-zinc-700 bg-zinc-900 p-1 text-zinc-300 hover:border-amber-400 hover:text-white"
                >
                  <ChevronDown className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {/* Right: Player Selector, Quick End/Pass, Fit/Wide, Log & Menu */}
            <div className="thin-scroll flex min-w-0 items-center gap-1 overflow-x-auto">
              {view.players.map((p, idx) => {
                const palette = PLAYER_COLOR_HEX[p.color];
                const isActive = idx === view.activePlayerIndex && view.phase !== 'GAME_OVER';
                const isInspected = p.id === inspectedId;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setInspectedPlayerId(p.id)}
                    title={`View ${p.name}'s Player Mat (TR ${p.tr})`}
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
                  className="inline-flex shrink-0 items-center gap-1 rounded border border-sky-500/40 bg-sky-950/60 px-1.5 py-1 text-[10px] font-bold text-sky-200 hover:border-sky-400"
                >
                  <Users className="h-3 w-3" />
                  <span className="hidden md:inline">{viewer?.name}</span>
                </button>
              )}

              {canEndTurn && viewer && (
                <button
                  type="button"
                  onClick={() => onCommand({ type: 'END_TURN', playerId: viewer.id })}
                  className="inline-flex shrink-0 items-center gap-1 rounded border border-sky-400/70 bg-sky-600 px-2 py-1 text-[10.5px] font-extrabold text-white hover:bg-sky-500"
                >
                  <SkipForward className="h-3 w-3" />
                  End
                </button>
              )}

              {canPassGen && viewer && (
                <button
                  type="button"
                  onClick={() => onCommand({ type: 'PASS_GENERATION', playerId: viewer.id })}
                  className="inline-flex shrink-0 items-center gap-1 rounded border border-amber-500/60 bg-amber-950/90 px-2 py-1 text-[10.5px] font-extrabold text-amber-200 hover:border-amber-400"
                >
                  <FastForward className="h-3 w-3" />
                  Pass
                </button>
              )}

              <button
                type="button"
                onClick={toggleWideMode}
                title={wideMode ? 'Fit Map & Player Mat in one screen' : 'Expand desktop board width'}
                className="hidden shrink-0 items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-[10.5px] font-semibold text-zinc-300 hover:border-amber-400 lg:inline-flex"
              >
                {wideMode ? <Minimize2 className="h-3 w-3" /> : <Maximize2 className="h-3 w-3" />}
                <span>{wideMode ? 'Fit' : 'Wide'}</span>
              </button>

              <button
                type="button"
                onClick={() => setShowLog((v) => !v)}
                aria-label="Mission Log"
                className="inline-flex shrink-0 items-center rounded border border-zinc-800 bg-zinc-900 p-1.5 text-zinc-300 hover:border-amber-400"
              >
                <ScrollText className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={onLeaveToMenu}
                aria-label="Leave to menu"
                className="inline-flex shrink-0 items-center rounded border border-zinc-800 bg-zinc-900 p-1.5 text-zinc-300 hover:border-red-400"
              >
                <Home className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Collapsed: Hand Cards Peeking Below Player Mat | Expanded: Full Swipe-Up Hand / Played Sheet */}
        {activeDrawer === 'none' ? (
          <div
            data-testid="peeking-hand-strip"
            style={{ touchAction: 'pan-x' }}
            className="thin-scroll flex h-[78px] items-start gap-2 overflow-x-auto overflow-y-hidden overscroll-x-contain px-2.5 pb-1 pt-0.5 sm:h-[88px]"
          >
            {handIds.length === 0 ? (
              <div className="flex h-full w-full items-center justify-center text-[11px] text-zinc-500">
                Swipe up to open Hand · No cards in hand
              </div>
            ) : (
              handIds.map((cid) => {
                const card = getCardOrThrow(cid);
                const check = viewer ? canPlayProjectCard(queryState, viewer.id, card) : null;
                return (
                  <div key={cid} className="shrink-0">
                    <CardView
                      card={card}
                      size="sm"
                      effectiveCost={check?.effectiveCost}
                      playerColor={viewer?.color}
                      selected={selectedHandCardId === card.id}
                      lockedReason={check && !check.ok ? check.reason : undefined}
                      onClick={() =>
                        setSelectedHandCardId(selectedHandCardId === card.id ? null : card.id)
                      }
                    />
                  </div>
                );
              })
            )}
          </div>
        ) : (
          <MobileCardPane
            mode={activeDrawer}
            view={view}
            inspectedPlayerId={inspectedId}
            selectedHandCardId={selectedHandCardId}
            canAct={canAct}
            hidePlayerBoard
            scrollContainerRef={cardListScrollRef}
            onSelectHandCard={setSelectedHandCardId}
            onInspectCard={onInspectCard}
            onCommand={onCommand}
          />
        )}
      </section>
    </>
  );
};
