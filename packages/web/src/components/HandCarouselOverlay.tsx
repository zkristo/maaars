import React, { useCallback, useEffect, useRef, useState } from 'react';
import { getCardOrThrow } from '@maaars/cards';
import { canPlayProjectCard, PlayerView } from '@maaars/engine';
import { useTabletopUiStore } from '../store/useTabletopUiStore';
import { viewToQueryState } from '../utils/viewHelpers';
import { CardView } from './CardView';

const STEP_PX = 92;

interface VelocitySample {
  x: number;
  t: number;
}

interface CarouselGesture {
  mode: 'touch' | 'mouse';
  startX: number;
  startY: number;
  lastX: number;
  startTime: number;
  axis: 'pending' | 'horizontal' | 'vertical';
  moved: boolean;
  caughtSpin: boolean;
}

function normalizePos(pos: number, count: number): number {
  if (count <= 1) return 0;
  if (count >= 3) return ((pos % count) + count) % count;
  return Math.max(0, Math.min(count - 1, pos));
}

function normalizeIndex(idx: number, count: number): number {
  if (count <= 1) return 0;
  const rounded = Math.round(idx);
  if (count >= 3) return ((rounded % count) + count) % count;
  return Math.max(0, Math.min(count - 1, rounded));
}

function getCarouselTransform(offset: number) {
  const abs = Math.abs(offset);
  const theta = Math.max(-1.45, Math.min(1.45, offset * 0.46));

  const tx = Math.sin(theta) * 230;
  const ty = (1 - Math.cos(theta)) * 42;
  const scale = Math.max(0.56, 1 - 0.13 * abs);
  const rotY = -Math.max(-62, Math.min(62, offset * 23));
  const rotZ = Math.max(-9, Math.min(9, offset * 2.8));
  const opacity = abs <= 2.6 ? 1 : Math.max(0, 1 - (abs - 2.6));
  const brightness = Math.max(0.72, 1 - 0.09 * Math.min(3, abs));
  const zIndex = Math.max(1, Math.round(60 - abs * 10));

  return { tx, ty, scale, rotY, rotZ, opacity, brightness, zIndex };
}

export const HandCarouselOverlay: React.FC<{
  view: PlayerView;
  openProgress: number;
  isDraggingVertical: boolean;
  onClose: () => void;
  onSelectHandCard: (cardId: string | null) => void;
}> = ({ view, openProgress, isDraggingVertical, onClose, onSelectHandCard }) => {
  const { handOpen, handIndex, selectedHandCardId, setHandIndex } = useTabletopUiStore();
  const [renderPos, setRenderPos] = useState<number>(handIndex);
  const [isDraggingHoriz, setIsDraggingHoriz] = useState(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const gestureRef = useRef<CarouselGesture | null>(null);
  const samplesRef = useRef<VelocitySample[]>([]);
  const posRef = useRef<number>(handIndex);
  const velRef = useRef<number>(0);
  const targetSnapRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastFrameTimeRef = useRef<number>(0);
  const ignoreCardClickRef = useRef(false);

  const queryState = viewToQueryState(view);
  const viewer = view.players.find((p) => p.id === view.viewerId);
  const handIds = view.viewerPrivate?.hand ?? [];

  const cardsWithMeta = handIds.map((id) => {
    const card = getCardOrThrow(id);
    const check = viewer ? canPlayProjectCard(queryState, viewer.id, card) : null;
    return { card, check };
  });

  const count = cardsWithMeta.length;
  const countRef = useRef(count);
  countRef.current = count;
  const handOpenRef = useRef(handOpen);
  handOpenRef.current = handOpen;

  const stopAnimation = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const startPhysicsLoop = useCallback(() => {
    if (rafRef.current !== null) return;
    lastFrameTimeRef.current = performance.now();

    const step = (now: number) => {
      rafRef.current = null;
      const n = countRef.current;
      if (n <= 1) {
        posRef.current = 0;
        velRef.current = 0;
        targetSnapRef.current = null;
        setRenderPos(0);
        return;
      }

      const dt = Math.min(0.05, Math.max(0.004, (now - lastFrameTimeRef.current) / 1000));
      lastFrameTimeRef.current = now;

      const prevRounded = normalizeIndex(posRef.current, n);
      let done = false;

      if (targetSnapRef.current === null && Math.abs(velRef.current) >= 1.6) {
        // Free Wheel-of-Fortune coasting with viscous friction
        velRef.current *= Math.exp(-2.6 * dt);
        let nextPos = posRef.current + velRef.current * dt;
        if (n >= 3) {
          nextPos = ((nextPos % n) + n) % n;
        } else if (nextPos < 0) {
          nextPos = 0;
          velRef.current = 0;
        } else if (nextPos > n - 1) {
          nextPos = n - 1;
          velRef.current = 0;
        }
        posRef.current = nextPos;
      } else {
        // Critically damped magnetic settle onto nearest integer or clicked card
        const rawSnap = targetSnapRef.current ?? Math.round(posRef.current);
        const snapTarget = n >= 3 ? rawSnap : Math.max(0, Math.min(n - 1, rawSnap));
        const hasTarget = targetSnapRef.current !== null;
        const err =
          n >= 3 && hasTarget
            ? ((((snapTarget - posRef.current) % n) + n + n / 2) % n) - n / 2
            : snapTarget - posRef.current;

        velRef.current += (140 * err - 22 * velRef.current) * dt;
        posRef.current += velRef.current * dt;

        const postErr =
          n >= 3 && hasTarget
            ? ((((snapTarget - posRef.current) % n) + n + n / 2) % n) - n / 2
            : snapTarget - posRef.current;

        if (Math.abs(postErr) < 0.005 && Math.abs(velRef.current) < 0.05) {
          const settled = normalizeIndex(snapTarget, n);
          posRef.current = settled;
          velRef.current = 0;
          targetSnapRef.current = null;
          done = true;
          setHandIndex(settled);
        }
      }

      posRef.current = normalizePos(posRef.current, n);

      const nextRounded = normalizeIndex(posRef.current, n);
      if (!done && nextRounded !== prevRounded) {
        try {
          navigator.vibrate?.(4);
        } catch {
          // Ignore haptics errors when unsupported
        }
      }

      setRenderPos(posRef.current);

      if (!done) {
        rafRef.current = window.requestAnimationFrame(step);
      }
    };

    rafRef.current = window.requestAnimationFrame(step);
  }, [setHandIndex]);

  useEffect(() => {
    const clamped = normalizeIndex(posRef.current, count);
    if (count === 0) {
      stopAnimation();
      posRef.current = 0;
      velRef.current = 0;
      targetSnapRef.current = null;
      setRenderPos(0);
      return;
    }
    if (posRef.current >= count || posRef.current < 0) {
      posRef.current = clamped;
      velRef.current = 0;
      targetSnapRef.current = null;
      setRenderPos(clamped);
      setHandIndex(clamped);
    }
  }, [count, setHandIndex, stopAnimation]);

  useEffect(() => {
    if (!handOpen) {
      stopAnimation();
      velRef.current = 0;
      targetSnapRef.current = null;
      const settled = normalizeIndex(handIndex, countRef.current);
      posRef.current = settled;
      setRenderPos(settled);
    }
  }, [handOpen, handIndex, stopAnimation]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    const armClickSuppress = () => {
      ignoreCardClickRef.current = true;
      window.setTimeout(() => {
        ignoreCardClickRef.current = false;
      }, 90);
    };

    const beginDrag = (mode: 'touch' | 'mouse', clientX: number, clientY: number) => {
      const wasSpinning =
        Math.abs(velRef.current) > 1.2 ||
        targetSnapRef.current !== null ||
        rafRef.current !== null;
      stopAnimation();
      velRef.current = 0;
      targetSnapRef.current = null;
      const now = performance.now();
      samplesRef.current = [{ x: clientX, t: now }];
      gestureRef.current = {
        mode,
        startX: clientX,
        startY: clientY,
        lastX: clientX,
        startTime: now,
        axis: 'pending',
        moved: false,
        caughtSpin: wasSpinning,
      };
    };

    const finishDrag = (endX: number) => {
      const g = gestureRef.current;
      gestureRef.current = null;
      setIsDraggingHoriz(false);
      if (!g) return;

      const n = countRef.current;
      const now = performance.now();

      if (g.axis === 'horizontal' && g.moved && n > 1) {
        const recent = samplesRef.current.filter((s) => now - s.t <= 90);
        let vPxPerSec = 0;

        if (recent.length >= 2) {
          const first = recent[0];
          const last = recent[recent.length - 1];
          const spanMs = last.t - first.t;
          if (spanMs >= 15) {
            vPxPerSec = ((last.x - first.x) / spanMs) * 1000;
          } else {
            const dtMs = Math.max(40, now - g.startTime);
            vPxPerSec = ((endX - g.startX) / dtMs) * 1000;
          }
        } else if (now - g.startTime < 90) {
          const dtMs = Math.max(40, now - g.startTime);
          vPxPerSec = ((endX - g.startX) / dtMs) * 1000;
        }

        const cardsPerSec = (-vPxPerSec / STEP_PX) * 1.45;
        velRef.current = Math.max(-28, Math.min(28, cardsPerSec));
        armClickSuppress();
        startPhysicsLoop();
        return;
      }

      if (g.caughtSpin) {
        armClickSuppress();
        if (Math.abs(posRef.current - Math.round(posRef.current)) > 0.01) {
          startPhysicsLoop();
        }
      } else if (g.axis === 'vertical' && Math.abs(posRef.current - Math.round(posRef.current)) > 0.01) {
        startPhysicsLoop();
      }
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) {
        gestureRef.current = null;
        setIsDraggingHoriz(false);
        return;
      }
      const t = e.touches[0];
      beginDrag('touch', t.clientX, t.clientY);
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
        const stepDx = t.clientX - g.lastX;
        g.lastX = t.clientX;
        if (Math.abs(dx) >= 6) g.moved = true;
        setIsDraggingHoriz(true);

        const n = countRef.current;
        if (n > 1) {
          posRef.current = normalizePos(posRef.current - stepDx / STEP_PX, n);
          setRenderPos(posRef.current);
          const now = performance.now();
          samplesRef.current = [
            ...samplesRef.current.filter((s) => now - s.t <= 90),
            { x: t.clientX, t: now },
          ];
        }
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      const g = gestureRef.current;
      if (!g || g.mode !== 'touch') return;
      const t = e.changedTouches[0];
      finishDrag(t ? t.clientX : g.lastX);
    };

    const onMouseDown = (e: MouseEvent) => {
      if (e.button !== 0 || (e.target as HTMLElement)?.closest('button')) return;
      beginDrag('mouse', e.clientX, e.clientY);
    };

    const onWindowMouseMove = (e: MouseEvent) => {
      const g = gestureRef.current;
      if (!g || g.mode !== 'mouse') return;
      const dx = e.clientX - g.startX;
      if (g.axis === 'pending') {
        if (Math.abs(dx) < 6) return;
        g.axis = 'horizontal';
      }
      g.moved = true;
      const stepDx = e.clientX - g.lastX;
      g.lastX = e.clientX;
      setIsDraggingHoriz(true);

      const n = countRef.current;
      if (n > 1) {
        posRef.current = normalizePos(posRef.current - stepDx / STEP_PX, n);
        setRenderPos(posRef.current);
        const now = performance.now();
        samplesRef.current = [
          ...samplesRef.current.filter((s) => now - s.t <= 90),
          { x: e.clientX, t: now },
        ];
      }
    };

    const onWindowMouseUp = (e: MouseEvent) => {
      const g = gestureRef.current;
      if (!g || g.mode !== 'mouse') return;
      finishDrag(e.clientX);
    };

    const onWheel = (e: WheelEvent) => {
      if (!handOpenRef.current || countRef.current <= 1) return;
      e.preventDefault();
      const rawDelta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      targetSnapRef.current = null;
      velRef.current = Math.max(-24, Math.min(24, velRef.current + rawDelta * 0.045));
      startPhysicsLoop();
    };

    stage.addEventListener('touchstart', onTouchStart, { passive: false });
    stage.addEventListener('touchmove', onTouchMove, { passive: false });
    stage.addEventListener('touchend', onTouchEnd, { passive: false });
    stage.addEventListener('touchcancel', onTouchEnd, { passive: false });
    stage.addEventListener('mousedown', onMouseDown);
    stage.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('mousemove', onWindowMouseMove);
    window.addEventListener('mouseup', onWindowMouseUp);

    return () => {
      stopAnimation();
      stage.removeEventListener('touchstart', onTouchStart);
      stage.removeEventListener('touchmove', onTouchMove);
      stage.removeEventListener('touchend', onTouchEnd);
      stage.removeEventListener('touchcancel', onTouchEnd);
      stage.removeEventListener('mousedown', onMouseDown);
      stage.removeEventListener('wheel', onWheel);
      window.removeEventListener('mousemove', onWindowMouseMove);
      window.removeEventListener('mouseup', onWindowMouseUp);
    };
  }, [startPhysicsLoop, stopAnimation]);

  useEffect(() => {
    if (!handOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const n = countRef.current;
      if (e.key === 'ArrowLeft' && n > 1) {
        e.preventDefault();
        const base = targetSnapRef.current ?? normalizeIndex(posRef.current, n);
        const next = n >= 3 ? (((base - 1) % n) + n) % n : Math.max(0, base - 1);
        targetSnapRef.current = next;
        startPhysicsLoop();
      } else if (e.key === 'ArrowRight' && n > 1) {
        e.preventDefault();
        const base = targetSnapRef.current ?? normalizeIndex(posRef.current, n);
        const next = n >= 3 ? (((base + 1) % n) + n) % n : Math.min(n - 1, base + 1);
        targetSnapRef.current = next;
        startPhysicsLoop();
      } else if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handOpen, onClose, startPhysicsLoop]);

  const activeIndex = normalizeIndex(renderPos, count);

  return (
    <>
      {/* Dim blurred backdrop behind Wheel-of-Fortune 3D Hand carousel */}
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

      {/* Fullscreen Pure 3D Cylindrical Card Wheel (swipe down anywhere to close) */}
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
        className="fixed inset-0 z-[35] flex flex-col items-center justify-center px-3 pb-safe"
      >
        <div
          ref={stageRef}
          data-testid="hand-carousel-stage"
          data-active-index={activeIndex}
          data-scroll-pos={renderPos.toFixed(2)}
          onClick={(e) => {
            if (ignoreCardClickRef.current) return;
            if (!(e.target as Element)?.closest('[data-carousel-card-id]')) {
              onClose();
            }
          }}
          style={{ perspective: '1100px', transformStyle: 'preserve-3d' }}
          className="relative flex h-full w-full flex-1 items-center justify-center overflow-hidden select-none"
        >
          {count > 0 &&
            cardsWithMeta.map(({ card, check }, idx) => {
              const offset =
                count >= 3
                  ? ((((idx - renderPos) % count) + count + count / 2) % count) - count / 2
                  : idx - renderPos;
              const absOffset = Math.abs(offset);
              const xform = getCarouselTransform(offset);
              const hidden = absOffset > 3.65;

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
                    transition:
                      isDraggingHoriz || rafRef.current !== null ? 'none' : undefined,
                  }}
                  className="absolute will-change-transform"
                >
                  <CardView
                    card={card}
                    size="carousel"
                    effectiveCost={check?.effectiveCost}
                    playerColor={viewer?.color}
                    selected={selectedHandCardId === card.id}
                    onClick={() => {
                      if (ignoreCardClickRef.current) return;
                      if (absOffset >= 0.45) {
                        targetSnapRef.current = idx;
                        startPhysicsLoop();
                      } else {
                        onSelectHandCard(selectedHandCardId === card.id ? null : card.id);
                      }
                    }}
                  />
                </div>
              );
            })}
        </div>
      </div>
    </>
  );
};
