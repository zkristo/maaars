import React, { useEffect, useRef, useState } from 'react';
import { PlayerCommand, PlayerView } from '@maaars/engine';
import { DevSession } from '../utils/devEdits';
import { getPlayedCardGroups } from '../utils/viewHelpers';
import { DevSpotButton } from './DevSpots';
import {
  PlayedActionsColumn,
  PlayedCardsArea,
  PlayedCorpPreludeStack,
  ScoringCardsRow,
} from './PlayedCardsArea';
import {
  PlayerBoardMat,
  PlayerMatChoiceSession,
  PlayerMatPaymentSession,
} from './PlayerBoardMat';

interface PagerDragState {
  mode: 'touch' | 'mouse';
  startX: number;
  startY: number;
  lastX: number;
  startTime: number;
  axis: 'pending' | 'horizontal' | 'vertical';
  moved: boolean;
}

function hasHorizontalScrollOverflow(target: EventTarget | null, root: HTMLElement): boolean {
  let el = target instanceof Element ? target : null;
  while (el && el !== root) {
    if (el instanceof HTMLElement && el.classList.contains('overflow-x-auto')) {
      if (el.scrollWidth > el.clientWidth + 4) return true;
    }
    el = el.parentElement;
  }
  return false;
}

export const PlayerMatPager: React.FC<{
  view: PlayerView;
  inspectedPlayerId: string;
  canAct: boolean;
  handOpen: boolean;
  paymentSession?: PlayerMatPaymentSession | null;
  matChoiceSession?: PlayerMatChoiceSession | null;
  dimAll?: boolean;
  isConversionSuppressed?: () => boolean;
  disableSwipe?: boolean;
  devSession?: DevSession | null;
  onChangeInspectedPlayerId: (id: string) => void;
  onCommand: (cmd: PlayerCommand) => void;
}> = ({
  view,
  inspectedPlayerId,
  canAct,
  handOpen,
  paymentSession = null,
  matChoiceSession = null,
  dimAll = false,
  isConversionSuppressed,
  disableSwipe = false,
  devSession = null,
  onChangeInspectedPlayerId,
  onCommand,
}) => {
  const [dragOffsetX, setDragOffsetX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const pagerRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<PagerDragState | null>(null);
  const suppressClickRef = useRef(false);

  const rawIdx = view.players.findIndex((p) => p.id === inspectedPlayerId);
  const activeIdx = rawIdx >= 0 ? rawIdx : 0;

  const playerIdsRef = useRef<string[]>([]);
  playerIdsRef.current = view.players.map((p) => p.id);
  const activeIdxRef = useRef(activeIdx);
  activeIdxRef.current = activeIdx;
  const swipeBlockedRef = useRef(
    handOpen || Boolean(paymentSession) || Boolean(matChoiceSession) || disableSwipe,
  );
  swipeBlockedRef.current =
    handOpen || Boolean(paymentSession) || Boolean(matChoiceSession) || disableSwipe;
  const onChangeRef = useRef(onChangeInspectedPlayerId);
  onChangeRef.current = onChangeInspectedPlayerId;

  useEffect(() => {
    const pager = pagerRef.current;
    if (!pager) return;

    const armSuppressClick = () => {
      suppressClickRef.current = true;
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 80);
    };

    const applyHorizontalDelta = (dx: number) => {
      const idx = activeIdxRef.current;
      const count = playerIdsRef.current.length;
      const atEdge = (idx === 0 && dx > 0) || (idx === count - 1 && dx < 0);
      setIsDragging(true);
      setDragOffsetX(atEdge ? dx * 0.28 : dx);
    };

    const finishGesture = (endX: number) => {
      const g = dragRef.current;
      dragRef.current = null;
      setIsDragging(false);
      setDragOffsetX(0);
      if (!g || g.axis !== 'horizontal' || !g.moved) return;

      armSuppressClick();

      const dx = endX - g.startX;
      const dt = Math.max(40, performance.now() - g.startTime);
      const vx = dx / dt;
      const ids = playerIdsRef.current;
      const idx = activeIdxRef.current;

      if ((dx < -45 || vx < -0.35) && idx < ids.length - 1) {
        onChangeRef.current(ids[idx + 1]);
      } else if ((dx > 45 || vx > 0.35) && idx > 0) {
        onChangeRef.current(ids[idx - 1]);
      }
    };

    const canStartGesture = (target: EventTarget | null) => {
      if (playerIdsRef.current.length <= 1 || swipeBlockedRef.current) return false;
      const el = target instanceof Element ? target : null;
      if (el?.closest('[role="dialog"], input, select, textarea')) return false;
      if (hasHorizontalScrollOverflow(target, pager)) return false;
      return true;
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1 || !canStartGesture(e.target)) {
        dragRef.current = null;
        return;
      }
      const t = e.touches[0];
      dragRef.current = {
        mode: 'touch',
        startX: t.clientX,
        startY: t.clientY,
        lastX: t.clientX,
        startTime: performance.now(),
        axis: 'pending',
        moved: false,
      };
    };

    const onTouchMove = (e: TouchEvent) => {
      const g = dragRef.current;
      if (!g || g.mode !== 'touch' || e.touches.length !== 1) return;
      const t = e.touches[0];
      const dx = t.clientX - g.startX;
      const dy = t.clientY - g.startY;
      g.lastX = t.clientX;

      if (g.axis === 'pending') {
        if (Math.hypot(dx, dy) < 8) return;
        if (Math.abs(dx) > Math.abs(dy) * 1.15) {
          g.axis = 'horizontal';
        } else {
          g.axis = 'vertical';
          return;
        }
      }

      if (g.axis === 'horizontal') {
        e.preventDefault();
        g.moved = true;
        applyHorizontalDelta(dx);
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      const g = dragRef.current;
      if (!g || g.mode !== 'touch') return;
      const t = e.changedTouches[0];
      finishGesture(t ? t.clientX : g.lastX);
    };

    const onMouseDown = (e: MouseEvent) => {
      if (e.button !== 0 || !canStartGesture(e.target)) return;
      dragRef.current = {
        mode: 'mouse',
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        startTime: performance.now(),
        axis: 'pending',
        moved: false,
      };
    };

    const onWindowMouseMove = (e: MouseEvent) => {
      const g = dragRef.current;
      if (!g || g.mode !== 'mouse') return;
      const dx = e.clientX - g.startX;
      const dy = e.clientY - g.startY;
      g.lastX = e.clientX;

      if (g.axis === 'pending') {
        if (Math.hypot(dx, dy) < 8) return;
        if (Math.abs(dx) > Math.abs(dy) * 1.15) {
          g.axis = 'horizontal';
        } else {
          g.axis = 'vertical';
          return;
        }
      }

      if (g.axis === 'horizontal') {
        g.moved = true;
        applyHorizontalDelta(dx);
      }
    };

    const onWindowMouseUp = (e: MouseEvent) => {
      const g = dragRef.current;
      if (!g || g.mode !== 'mouse') return;
      finishGesture(e.clientX);
    };

    pager.addEventListener('touchstart', onTouchStart, { passive: false });
    pager.addEventListener('touchmove', onTouchMove, { passive: false });
    pager.addEventListener('touchend', onTouchEnd, { passive: false });
    pager.addEventListener('touchcancel', onTouchEnd, { passive: false });
    pager.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onWindowMouseMove);
    window.addEventListener('mouseup', onWindowMouseUp);

    return () => {
      pager.removeEventListener('touchstart', onTouchStart);
      pager.removeEventListener('touchmove', onTouchMove);
      pager.removeEventListener('touchend', onTouchEnd);
      pager.removeEventListener('touchcancel', onTouchEnd);
      pager.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onWindowMouseMove);
      window.removeEventListener('mouseup', onWindowMouseUp);
    };
  }, []);

  const inspectedPlayer = view.players[activeIdx];
  const isGameOver = view.phase === 'GAME_OVER';
  const cardsDimmed = Boolean(paymentSession || matChoiceSession || dimAll);
  // Action cards lie on the corporation, right below its own effect
  const corpCovered = new Set(
    view.players
      .filter((player) => {
        const groupIds = getPlayedCardGroups(view, player).map((g) => g.id);
        return groupIds.includes('corp') && groupIds.includes('tap');
      })
      .map((player) => player.id),
  );

  return (
    <div
      ref={pagerRef}
      data-testid="player-mat-pager"
      data-active-player-index={activeIdx}
      data-inspected-player-id={inspectedPlayer?.id ?? ''}
      onClickCapture={(e) => {
        if (suppressClickRef.current) {
          e.stopPropagation();
          e.preventDefault();
        }
      }}
      style={{ touchAction: 'pan-y' }}
      className="flex min-h-0 w-full flex-1 flex-col overflow-hidden"
    >
      <div
        data-testid="player-mat-pager-track"
        style={{
          transform: `translate3d(calc(${-activeIdx * 100}% + ${dragOffsetX.toFixed(1)}px), 0, 0)`,
          transition: isDragging ? 'none' : 'transform 320ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
        className="flex min-h-0 w-full flex-1 will-change-transform"
      >
        {view.players.map((player) => (
          <div
            key={player.id}
            className="flex h-full min-h-0 w-full shrink-0 flex-col bg-zinc-950"
          >
            <div
              data-testid="player-mat-row"
              className={`flex w-full gap-1.5 px-1.5 pt-1 ${
                isGameOver ? 'shrink-0' : 'min-h-0 flex-1'
              }`}
            >
              <div
                className={`flex min-h-0 w-[26%] shrink-0 flex-col ${corpCovered.has(player.id) ? '' : 'gap-1.5'}`}
              >
                {!isGameOver && (
                  <>
                    <div
                      data-testid="player-corp-prelude-dock"
                      style={{ containerType: 'inline-size' }}
                      className={`relative w-full shrink-0 ${corpCovered.has(player.id) ? '' : 'aspect-[7/5]'}`}
                    >
                      <PlayedCorpPreludeStack
                        view={view}
                        inspectedPlayerId={player.id}
                        covered={corpCovered.has(player.id)}
                        dimmed={cardsDimmed}
                      />
                      {devSession && (
                        <DevSpotButton
                          spot="corporation"
                          label="corporation"
                          picked={false}
                          onClick={() =>
                            devSession.onTap({ kind: 'cards', place: 'table', type: 'corporation' })
                          }
                          className="inset-0"
                        />
                      )}
                    </div>
                    <div className="relative z-10 flex min-h-0 flex-1 flex-col">
                      <PlayedActionsColumn
                        view={view}
                        inspectedPlayerId={player.id}
                        dimmed={cardsDimmed}
                      />
                      {devSession && (
                        <DevSpotButton
                          spot="action-cards"
                          label="action cards"
                          picked={false}
                          onClick={() =>
                            devSession.onTap({ kind: 'cards', place: 'table', type: 'active' })
                          }
                          className="inset-x-0 bottom-1 top-0"
                        />
                      )}
                    </div>
                  </>
                )}
              </div>
              <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-1.5">
                <div
                  data-testid="player-mat-right-slot"
                  className="relative aspect-[2062/1500] w-full shrink-0"
                >
                  <PlayerBoardMat
                    view={view}
                    inspectedPlayerId={player.id}
                    canAct={canAct}
                    paymentSession={player.id === view.viewerId ? paymentSession : null}
                    matChoiceSession={player.id === view.viewerId ? matChoiceSession : null}
                    isConversionSuppressed={isConversionSuppressed}
                    devSession={devSession}
                    onCommand={onCommand}
                  />
                  {dimAll && (
                    <div
                      data-testid="player-mat-dim-scrim"
                      className="pointer-events-none absolute inset-0 z-20 bg-black/60"
                    />
                  )}
                </div>
                {!isGameOver && (
                  <div className="relative flex min-h-0 flex-1 flex-col">
                    <PlayedCardsArea
                      view={view}
                      inspectedPlayerId={player.id}
                      dimmed={cardsDimmed}
                    />
                    {devSession && (
                      <DevSpotButton
                        spot="played-cards"
                        label="played cards"
                        picked={false}
                        onClick={() =>
                          devSession.onTap({ kind: 'cards', place: 'table', type: null })
                        }
                        className="inset-x-0 bottom-1 top-0"
                      />
                    )}
                  </div>
                )}
              </div>
            </div>
            {isGameOver && (
              <div className="relative flex min-h-0 w-full flex-1 flex-col overflow-hidden">
                <ScoringCardsRow view={view} playerId={player.id} />
                {devSession && (
                  <DevSpotButton
                    spot="played-cards"
                    label="played cards"
                    picked={false}
                    onClick={() => devSession.onTap({ kind: 'cards', place: 'table', type: null })}
                    className="inset-1"
                  />
                )}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};
