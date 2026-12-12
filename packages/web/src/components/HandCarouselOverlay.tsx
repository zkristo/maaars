import React, { useEffect, useRef, useState } from 'react';
import { CardDef, getCardOrThrow } from '@maaars/cards';
import { canPlayProjectCard, PlayerView } from '@maaars/engine';
import { ChevronDown, ChevronLeft, ChevronRight, Maximize2 } from 'lucide-react';
import { useTabletopUiStore } from '../store/useTabletopUiStore';
import { viewToQueryState } from '../utils/viewHelpers';
import { CardView } from './CardView';

type HandFilter = 'all' | 'playable' | 'active';

interface CarouselGesture {
  mode: 'touch' | 'mouse';
  startX: number;
  startY: number;
  startTime: number;
  axis: 'pending' | 'horizontal' | 'vertical';
  moved: boolean;
}

function getCarouselTransform(offset: number) {
  const abs = Math.abs(offset);
  const sign = offset < 0 ? -1 : offset > 0 ? 1 : 0;

  let tx: number;
  if (abs <= 1) {
    tx = sign * 108 * abs;
  } else if (abs <= 2) {
    tx = sign * (108 + 68 * (abs - 1));
  } else {
    tx = sign * Math.min(215, 176 + 24 * (abs - 2));
  }

  const ty = abs <= 2 ? abs * 14 : 28 + (abs - 2) * 8;

  let scale: number;
  if (abs <= 1) {
    scale = 1 - 0.16 * abs;
  } else if (abs <= 2) {
    scale = 0.84 - 0.14 * (abs - 1);
  } else {
    scale = Math.max(0.52, 0.7 - 0.12 * (abs - 2));
  }

  const rotY =
    abs <= 1 ? -sign * 22 * abs : -sign * Math.min(42, 22 + 12 * (abs - 1));
  const rotZ = abs <= 2 ? sign * 3.8 * abs : sign * 8;

  let opacity: number;
  if (abs <= 1) {
    opacity = 1 - 0.08 * abs;
  } else if (abs <= 2) {
    opacity = 0.92 - 0.18 * (abs - 1);
  } else {
    opacity = Math.max(0, 0.74 - 0.42 * (abs - 2));
  }

  const brightness = Math.max(0.55, 1 - 0.16 * Math.min(2.5, abs));
  const zIndex = Math.max(1, Math.round(50 - abs * 10));

  return { tx, ty, scale, rotY, rotZ, opacity, brightness, zIndex };
}

export const HandCarouselOverlay: React.FC<{
  view: PlayerView;
  canAct: boolean;
  openProgress: number;
  isDraggingVertical: boolean;
  onClose: () => void;
  onSelectHandCard: (cardId: string | null) => void;
  onInspectCard: (card: CardDef) => void;
}> = ({
  view,
  canAct,
  openProgress,
  isDraggingVertical,
  onClose,
  onSelectHandCard,
  onInspectCard,
}) => {
  const { handOpen, handIndex, selectedHandCardId, setHandIndex } = useTabletopUiStore();
  const [filter, setFilter] = useState<HandFilter>('all');
  const [dragDeltaX, setDragDeltaX] = useState(0);
  const [draggingHoriz, setDraggingHoriz] = useState(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const gestureRef = useRef<CarouselGesture | null>(null);
  const dragDeltaRef = useRef(0);
  const ignoreCardClickRef = useRef(false);

  const queryState = viewToQueryState(view);
  const viewer = view.players.find((p) => p.id === view.viewerId);
  const handIds = view.viewerPrivate?.hand ?? [];

  const cardsWithMeta = handIds
    .map((id) => {
      const card = getCardOrThrow(id);
      const check = viewer ? canPlayProjectCard(queryState, viewer.id, card) : null;
      return { card, check };
    })
    .filter(({ card, check }) => {
      if (filter === 'playable') return Boolean(check?.ok);
      if (filter === 'active') return card.type === 'active';
      return true;
    });

  const count = cardsWithMeta.length;
  const safeIndex = count > 0 ? (((handIndex % count) + count) % count) : 0;

  const countRef = useRef(count);
  const safeIndexRef = useRef(safeIndex);
  countRef.current = count;
  safeIndexRef.current = safeIndex;

  const rotateBy = (delta: number) => {
    const n = countRef.current;
    if (n <= 1 || delta === 0) return;
    const cur = safeIndexRef.current;
    if (n >= 3) {
      setHandIndex((((cur + delta) % n) + n) % n);
    } else {
      setHandIndex(Math.max(0, Math.min(n - 1, cur + delta)));
    }
  };

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    const finishSwipe = (endX: number) => {
      const g = gestureRef.current;
      gestureRef.current = null;
      const dx = g ? endX - g.startX : dragDeltaRef.current;
      const dt = g ? Math.max(40, performance.now() - g.startTime) : 120;
      const vx = Math.max(-1.2, Math.min(1.2, dx / dt));

      if (g?.axis === 'horizontal' && countRef.current > 1) {
        let steps = Math.round(-dx / 135);
        if (steps === 0 && (Math.abs(dx) >= 38 || Math.abs(vx) >= 0.35)) {
          steps = dx < 0 ? 1 : -1;
        }
        if (steps !== 0) {
          rotateBy(steps);
        }
        if (g.moved) {
          ignoreCardClickRef.current = true;
          window.setTimeout(() => {
            ignoreCardClickRef.current = false;
          }, 80);
        }
      }

      dragDeltaRef.current = 0;
      setDragDeltaX(0);
      setDraggingHoriz(false);
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) {
        gestureRef.current = null;
        return;
      }
      const t = e.touches[0];
      gestureRef.current = {
        mode: 'touch',
        startX: t.clientX,
        startY: t.clientY,
        startTime: performance.now(),
        axis: 'pending',
        moved: false,
      };
    };

    const onTouchMove = (e: TouchEvent) => {
      const g = gestureRef.current;
      if (!g || g.mode !== 'touch' || e.touches.length !== 1) return;
      const t = e.touches[0];
      const dx = t.clientX - g.startX;
      const dy = t.clientY - g.startY;

      if (g.axis === 'pending') {
        if (Math.hypot(dx, dy) < 6) return;
        if (Math.abs(dx) >= Math.abs(dy)) {
          g.axis = 'horizontal';
        } else {
          g.axis = 'vertical';
          return;
        }
      }

      if (g.axis === 'horizontal') {
        e.preventDefault();
        g.moved = true;
        dragDeltaRef.current = dx;
        setDragDeltaX(dx);
        setDraggingHoriz(true);
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      const g = gestureRef.current;
      if (!g || g.mode !== 'touch') return;
      const t = e.changedTouches[0];
      finishSwipe(t ? t.clientX : g.startX + dragDeltaRef.current);
    };

    const onMouseDown = (e: MouseEvent) => {
      if (e.button !== 0 || (e.target as HTMLElement)?.closest('button')) return;
      gestureRef.current = {
        mode: 'mouse',
        startX: e.clientX,
        startY: e.clientY,
        startTime: performance.now(),
        axis: 'horizontal',
        moved: false,
      };
    };

    const onWindowMouseMove = (e: MouseEvent) => {
      const g = gestureRef.current;
      if (!g || g.mode !== 'mouse') return;
      const dx = e.clientX - g.startX;
      if (!g.moved && Math.abs(dx) < 6) return;
      g.moved = true;
      dragDeltaRef.current = dx;
      setDragDeltaX(dx);
      setDraggingHoriz(true);
    };

    const onWindowMouseUp = (e: MouseEvent) => {
      const g = gestureRef.current;
      if (!g || g.mode !== 'mouse') return;
      finishSwipe(e.clientX);
    };

    stage.addEventListener('touchstart', onTouchStart, { passive: false });
    stage.addEventListener('touchmove', onTouchMove, { passive: false });
    stage.addEventListener('touchend', onTouchEnd, { passive: false });
    stage.addEventListener('touchcancel', onTouchEnd, { passive: false });
    stage.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onWindowMouseMove);
    window.addEventListener('mouseup', onWindowMouseUp);
    return () => {
      stage.removeEventListener('touchstart', onTouchStart);
      stage.removeEventListener('touchmove', onTouchMove);
      stage.removeEventListener('touchend', onTouchEnd);
      stage.removeEventListener('touchcancel', onTouchEnd);
      stage.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onWindowMouseMove);
      window.removeEventListener('mouseup', onWindowMouseUp);
    };
  }, []);

  useEffect(() => {
    if (!handOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        rotateBy(-1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        rotateBy(1);
      } else if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handOpen, onClose]);

  const frontEntry = count > 0 ? cardsWithMeta[safeIndex] : null;
  const virtualIndex = safeIndex - dragDeltaX / 135;

  return (
    <>
      {/* Dim backdrop behind 3D hand carousel */}
      <div
        aria-hidden="true"
        onClick={onClose}
        style={{
          opacity: openProgress,
          transition: isDraggingVertical ? 'none' : 'opacity 280ms cubic-bezier(0.22, 1, 0.36, 1)',
          pointerEvents: handOpen ? 'auto' : 'none',
        }}
        className="fixed inset-0 z-30 bg-black/75 backdrop-blur-sm"
      />

      {/* Fullscreen Smooth Swipe-Up 3D Card Fan Overlay */}
      <div
        data-testid="hand-carousel-overlay"
        data-hand-open={handOpen ? 'true' : 'false'}
        aria-hidden={!handOpen && openProgress <= 0.05}
        style={{
          transform: `translate3d(0, ${((1 - openProgress) * 100).toFixed(2)}%, 0) scale(${(
            0.92 +
            0.08 * openProgress
          ).toFixed(4)})`,
          opacity: Math.min(1, openProgress * 1.35),
          transition: isDraggingVertical
            ? 'none'
            : 'transform 320ms cubic-bezier(0.22, 1, 0.36, 1), opacity 260ms ease',
          pointerEvents: handOpen || openProgress > 0.05 ? 'auto' : 'none',
          touchAction: 'none',
        }}
        className="fixed inset-0 z-[35] flex flex-col items-center justify-between px-3 pt-3 pb-5 pb-safe"
      >
        {/* Top Handle, Filter Pills & Minimize Button */}
        <div className="flex w-full max-w-lg flex-col items-center gap-2">
          <div className="h-1.5 w-12 rounded-full bg-zinc-400/70" />
          <div className="flex w-full items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {(
                [
                  { id: 'all' as const, label: `All (${handIds.length})` },
                  { id: 'playable' as const, label: 'Playable' },
                  { id: 'active' as const, label: 'Blue' },
                ]
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    setFilter(f.id);
                    setHandIndex(0);
                  }}
                  className={`rounded-md border px-2.5 py-1 text-xs font-bold transition ${
                    filter === f.id
                      ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                      : 'border-zinc-700 bg-zinc-900/90 text-zinc-300 hover:border-zinc-500'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              data-testid="hand-carousel-close"
              aria-label="Minimize Hand"
              onClick={onClose}
              className="inline-flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-900/90 px-2.5 py-1 text-xs font-bold text-zinc-200 hover:border-amber-400"
            >
              <ChevronDown className="h-4 w-4" />
              <span className="hidden sm:inline">Minimize</span>
            </button>
          </div>
        </div>

        {/* Center 3D Rotating Card Ring */}
        <div
          ref={stageRef}
          data-testid="hand-carousel-stage"
          data-active-index={safeIndex}
          style={{ perspective: '1100px', transformStyle: 'preserve-3d' }}
          className="relative flex w-full flex-1 items-center justify-center overflow-hidden select-none"
        >
          {count === 0 ? (
            <div className="rounded-xl border border-zinc-800 bg-zinc-900/85 px-6 py-8 text-center text-sm text-zinc-400">
              No cards in hand match this filter.
            </div>
          ) : (
            <>
              {count > 1 && (
                <>
                  <button
                    type="button"
                    aria-label="Previous card"
                    onClick={() => rotateBy(-1)}
                    className="hidden sm:inline-flex absolute left-4 z-50 rounded-full border border-zinc-700 bg-zinc-900/90 p-2 text-zinc-200 shadow-xl hover:border-amber-400"
                  >
                    <ChevronLeft className="h-5 w-5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Next card"
                    onClick={() => rotateBy(1)}
                    className="hidden sm:inline-flex absolute right-4 z-50 rounded-full border border-zinc-700 bg-zinc-900/90 p-2 text-zinc-200 shadow-xl hover:border-amber-400"
                  >
                    <ChevronRight className="h-5 w-5" />
                  </button>
                </>
              )}

              {cardsWithMeta.map(({ card, check }, idx) => {
                const offset =
                  count >= 3
                    ? ((((idx - virtualIndex) % count) + count + count / 2) % count) -
                      count / 2
                    : idx - virtualIndex;
                const absOffset = Math.abs(offset);
                const xform = getCarouselTransform(offset);
                const hidden = absOffset > 3.2;

                return (
                  <div
                    key={card.id}
                    data-carousel-card-id={card.id}
                    data-carousel-offset={Math.round(offset)}
                    style={{
                      left: '50%',
                      top: '50%',
                      zIndex: xform.zIndex,
                      opacity: hidden ? 0 : xform.opacity,
                      pointerEvents: hidden ? 'none' : 'auto',
                      filter: `brightness(${xform.brightness.toFixed(2)})`,
                      transform: `translate(-50%, -50%) translate3d(${xform.tx.toFixed(1)}px, ${xform.ty.toFixed(1)}px, 0) scale(${xform.scale.toFixed(3)}) rotateY(${xform.rotY.toFixed(1)}deg) rotateZ(${xform.rotZ.toFixed(1)}deg)`,
                      transition: draggingHoriz
                        ? 'none'
                        : 'transform 320ms cubic-bezier(0.22, 1, 0.36, 1), opacity 240ms ease, filter 240ms ease',
                    }}
                    className="absolute will-change-transform"
                  >
                    <CardView
                      card={card}
                      size="lg"
                      effectiveCost={check?.effectiveCost}
                      playerColor={viewer?.color}
                      selected={selectedHandCardId === card.id}
                      lockedReason={check && !check.ok ? check.reason : undefined}
                      onInspect={onInspectCard}
                      onClick={() => {
                        if (ignoreCardClickRef.current) return;
                        if (absOffset >= 0.45) {
                          setHandIndex(idx);
                        } else {
                          onSelectHandCard(selectedHandCardId === card.id ? null : card.id);
                        }
                      }}
                    />
                  </div>
                );
              })}
            </>
          )}
        </div>

        {/* Bottom Front-Card Footer: Counter, Play Trigger, Inspect */}
        <div className="flex w-full max-w-md flex-col items-center gap-2">
          {frontEntry ? (
            <>
              <div className="flex w-full items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-900/90 px-3 py-2 shadow-xl backdrop-blur-md">
                <div className="min-w-0 flex-1">
                  <div className="truncate font-display text-xs font-black text-amber-200">
                    {frontEntry.card.name}
                  </div>
                  <div className="text-[10.5px] text-zinc-400">
                    {safeIndex + 1} / {count} · Swipe left/right to rotate · Swipe down to close
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    aria-label={`Inspect ${frontEntry.card.name}`}
                    onClick={() => onInspectCard(frontEntry.card)}
                    className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800 px-2.5 py-1.5 text-xs font-bold text-zinc-200 hover:border-amber-400"
                  >
                    <Maximize2 className="h-3.5 w-3.5" />
                  </button>

                  {frontEntry.check?.ok && canAct && view.phase === 'ACTION_PHASE' ? (
                    <button
                      type="button"
                      onClick={() => onSelectHandCard(frontEntry.card.id)}
                      className="rounded-lg bg-gradient-to-b from-amber-400 to-amber-600 px-3.5 py-1.5 text-xs font-black text-zinc-950 shadow hover:from-amber-300"
                    >
                      Play ({frontEntry.check.effectiveCost} M€)
                    </button>
                  ) : (
                    <span className="max-w-[140px] truncate rounded-md border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-[10.5px] font-semibold text-zinc-400">
                      {!canAct || view.phase !== 'ACTION_PHASE'
                        ? 'Wait turn'
                        : frontEntry.check?.reason ?? 'Locked'}
                    </span>
                  )}
                </div>
              </div>
            </>
          ) : (
            <div className="text-[11px] text-zinc-500">Swipe down anywhere to return</div>
          )}
        </div>
      </div>
    </>
  );
};
