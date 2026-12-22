import React, { useCallback, useEffect, useRef } from 'react';

export interface HoldRepeatOptions<TArg> {
  onStep: (arg: TArg, meta: { isHoldTick: boolean }) => boolean | void;
  resetKey?: unknown;
  holdDelayMs?: number;
  initialIntervalMs?: number;
  fastIntervalMs?: number;
  rampCount?: number;
  moveCancelPx?: number;
}

interface ActiveHoldPress<TArg> {
  mode: 'touch' | 'mouse';
  arg: TArg;
  startX: number;
  startY: number;
  holdStarted: boolean;
  moved: boolean;
  ticks: number;
  timer: number | null;
}

/**
 * Fires `onStep` once on short tap, or continuously streams `onStep` while held until
 * released or `onStep` returns `false`.
 */
export function useHoldRepeatAction<TArg>({
  onStep,
  resetKey,
  holdDelayMs = 260,
  initialIntervalMs = 95,
  fastIntervalMs = 55,
  rampCount = 6,
  moveCancelPx = 12,
}: HoldRepeatOptions<TArg>) {
  const onStepRef = useRef(onStep);
  onStepRef.current = onStep;

  const pressRef = useRef<ActiveHoldPress<TArg> | null>(null);
  const suppressNextClickRef = useRef(false);
  const suppressResetTimerRef = useRef<number | null>(null);
  const lastTouchTimeRef = useRef(0);

  const clearTimers = useCallback(() => {
    if (pressRef.current?.timer !== null && pressRef.current?.timer !== undefined) {
      window.clearTimeout(pressRef.current.timer);
      pressRef.current.timer = null;
    }
  }, []);

  const armClickSuppress = useCallback((timeoutMs: number) => {
    suppressNextClickRef.current = true;
    if (suppressResetTimerRef.current !== null) {
      window.clearTimeout(suppressResetTimerRef.current);
    }
    suppressResetTimerRef.current = window.setTimeout(() => {
      suppressNextClickRef.current = false;
      suppressResetTimerRef.current = null;
    }, timeoutMs);
  }, []);

  useEffect(() => {
    clearTimers();
    pressRef.current = null;
    suppressNextClickRef.current = false;
    if (suppressResetTimerRef.current !== null) {
      window.clearTimeout(suppressResetTimerRef.current);
      suppressResetTimerRef.current = null;
    }
  }, [clearTimers, resetKey]);

  const scheduleTick = useCallback(
    (delayMs: number) => {
      const p = pressRef.current;
      if (!p) return;
      p.timer = window.setTimeout(() => {
        const cur = pressRef.current;
        if (!cur) return;
        cur.holdStarted = true;
        cur.ticks += 1;
        const shouldContinue = onStepRef.current(cur.arg, { isHoldTick: true });
        if (shouldContinue === false || pressRef.current !== cur) {
          cur.timer = null;
          return;
        }
        const nextDelay = cur.ticks >= rampCount ? fastIntervalMs : initialIntervalMs;
        scheduleTick(nextDelay);
      }, delayMs);
    },
    [fastIntervalMs, initialIntervalMs, rampCount],
  );

  const finishPress = useCallback(
    (mode?: 'touch' | 'mouse') => {
      const p = pressRef.current;
      if (!p || (mode && p.mode !== mode)) return;
      clearTimers();
      if (p.holdStarted) {
        armClickSuppress(p.mode === 'touch' ? 200 : 0);
      } else if (p.moved) {
        armClickSuppress(0);
      }
      pressRef.current = null;
    },
    [armClickSuppress, clearTimers],
  );

  useEffect(() => {
    const onWinMouseUp = () => finishPress('mouse');
    const onWinTouchEnd = () => finishPress('touch');
    window.addEventListener('mouseup', onWinMouseUp);
    window.addEventListener('touchend', onWinTouchEnd);
    window.addEventListener('touchcancel', onWinTouchEnd);
    return () => {
      window.removeEventListener('mouseup', onWinMouseUp);
      window.removeEventListener('touchend', onWinTouchEnd);
      window.removeEventListener('touchcancel', onWinTouchEnd);
      clearTimers();
      pressRef.current = null;
      if (suppressResetTimerRef.current !== null) {
        window.clearTimeout(suppressResetTimerRef.current);
      }
    };
  }, [clearTimers, finishPress]);

  const getHandlers = (argOrResolver: TArg | ((e: { target: EventTarget | null }) => TArg)) => {
    const resolveArg = (e: { target: EventTarget | null }): TArg =>
      typeof argOrResolver === 'function'
        ? (argOrResolver as (ev: { target: EventTarget | null }) => TArg)(e)
        : argOrResolver;

    return {
      onTouchStart: (e: React.TouchEvent) => {
        if (e.touches.length !== 1) {
          clearTimers();
          pressRef.current = null;
          return;
        }
        lastTouchTimeRef.current = Date.now();
        clearTimers();
        suppressNextClickRef.current = false;
        const t = e.touches[0];
        pressRef.current = {
          mode: 'touch',
          arg: resolveArg(e),
          startX: t.clientX,
          startY: t.clientY,
          holdStarted: false,
          moved: false,
          ticks: 0,
          timer: null,
        };
        scheduleTick(holdDelayMs);
      },
      onTouchMove: (e: React.TouchEvent) => {
        const p = pressRef.current;
        if (!p || p.mode !== 'touch' || e.touches.length !== 1) return;
        const dist = Math.hypot(
          e.touches[0].clientX - p.startX,
          e.touches[0].clientY - p.startY,
        );
        if (!p.holdStarted && dist >= moveCancelPx) {
          p.moved = true;
          clearTimers();
        } else if (p.holdStarted && dist >= 48) {
          clearTimers();
        }
      },
      onTouchEnd: () => finishPress('touch'),
      onTouchCancel: () => finishPress('touch'),
      onMouseDown: (e: React.MouseEvent) => {
        if (e.button !== 0 || Date.now() - lastTouchTimeRef.current < 500) return;
        clearTimers();
        suppressNextClickRef.current = false;
        pressRef.current = {
          mode: 'mouse',
          arg: resolveArg(e),
          startX: e.clientX,
          startY: e.clientY,
          holdStarted: false,
          moved: false,
          ticks: 0,
          timer: null,
        };
        scheduleTick(holdDelayMs);
      },
      onMouseMove: (e: React.MouseEvent) => {
        const p = pressRef.current;
        if (!p || p.mode !== 'mouse') return;
        const dist = Math.hypot(e.clientX - p.startX, e.clientY - p.startY);
        if (!p.holdStarted && dist >= moveCancelPx) {
          p.moved = true;
          clearTimers();
        } else if (p.holdStarted && dist >= 48) {
          clearTimers();
        }
      },
      onMouseUp: () => finishPress('mouse'),
      onMouseLeave: () => {
        const p = pressRef.current;
        if (p?.mode === 'mouse') {
          clearTimers();
        }
      },
      onClick: (e: React.MouseEvent) => {
        e.stopPropagation();
        if (suppressNextClickRef.current) {
          suppressNextClickRef.current = false;
          return;
        }
        onStepRef.current(resolveArg(e), { isHoldTick: false });
      },
      onContextMenu: (e: React.MouseEvent) => {
        e.preventDefault();
      },
    };
  };

  return { getHandlers };
}
