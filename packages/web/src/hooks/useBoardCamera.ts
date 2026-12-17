import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTabletopUiStore } from '../store/useTabletopUiStore';
import {
  BOARD_H,
  BOARD_W,
  CameraBox,
  clampCamera,
  FULL_CAMERA,
} from '../utils/boardGeometry';

const LOUPE_HOLD_MS = 500;
const LOUPE_CANCEL_MOVE_PX = 10;
const CAMERA_ZOOM_DURATION_MS = 200;

type TouchGestureState =
  | { kind: 'none' }
  | { kind: 'idleTouch'; moved: boolean; startX: number; startY: number }
  | { kind: 'pan'; moved: boolean; startX: number; startY: number; origCam: CameraBox }
  | { kind: 'loupe' }
  | {
      kind: 'pinch';
      startDist: number;
      origCam: CameraBox;
      focalBoardX: number;
      focalBoardY: number;
    };

export function useBoardCamera() {
  const [camera, setCamera] = useState<CameraBox>(FULL_CAMERA);
  const [pendingZoomed, setPendingZoomed] = useState<boolean | null>(null);
  const [loupePoint, setLoupePoint] = useState<{ x: number; y: number } | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const cameraRef = useRef<CameraBox>(FULL_CAMERA);
  cameraRef.current = camera;

  const dragRef = useRef<{
    active: boolean;
    canPan: boolean;
    moved: boolean;
    loupe: boolean;
    startX: number;
    startY: number;
    origCam: CameraBox;
  } | null>(null);
  const touchGestureRef = useRef<TouchGestureState>({ kind: 'none' });
  const loupeTimerRef = useRef<number | null>(null);
  const loupeActiveRef = useRef(false);
  const ignoreNextClickRef = useRef(false);
  const animRafRef = useRef<number | null>(null);

  const setBoardLoupeActive = useTabletopUiStore((s) => s.setBoardLoupeActive);
  const setBoardZoomed = useTabletopUiStore((s) => s.setBoardZoomed);
  const boardZoomResetSeq = useTabletopUiStore((s) => s.boardZoomResetSeq);
  const boardZoomTarget = useTabletopUiStore((s) => s.boardZoomTarget);
  const prevResetSeqRef = useRef(boardZoomResetSeq);
  const prevZoomTargetSeqRef = useRef(boardZoomTarget?.seq ?? 0);

  const cancelCameraAnim = useCallback(() => {
    if (animRafRef.current !== null) {
      window.cancelAnimationFrame(animRafRef.current);
      animRafRef.current = null;
    }
  }, []);

  const updateCamera = useCallback((next: CameraBox) => {
    cameraRef.current = next;
    setCamera(next);
  }, []);

  const animateCameraTo = useCallback(
    (rawTarget: CameraBox) => {
      const target = clampCamera(rawTarget);
      const willBeZoomed = target.w < BOARD_W - 2;
      cancelCameraAnim();
      setPendingZoomed(willBeZoomed);
      setBoardZoomed(willBeZoomed);

      const start = cameraRef.current;
      if (
        Math.abs(start.x - target.x) < 0.5 &&
        Math.abs(start.y - target.y) < 0.5 &&
        Math.abs(start.w - target.w) < 0.5
      ) {
        updateCamera(target);
        setPendingZoomed(null);
        return;
      }

      const startTime = performance.now();

      const step = (now: number) => {
        const t = Math.min(1, Math.max(0, (now - startTime) / CAMERA_ZOOM_DURATION_MS));
        const ease = 1 - (1 - t) ** 3;
        updateCamera({
          x: start.x + (target.x - start.x) * ease,
          y: start.y + (target.y - start.y) * ease,
          w: start.w + (target.w - start.w) * ease,
          h: start.h + (target.h - start.h) * ease,
        });
        if (t < 1) {
          animRafRef.current = window.requestAnimationFrame(step);
        } else {
          animRafRef.current = null;
          updateCamera(target);
          setPendingZoomed(null);
        }
      };

      animRafRef.current = window.requestAnimationFrame(step);
    },
    [cancelCameraAnim, setBoardZoomed, updateCamera],
  );

  const zoomToCamera = useCallback(
    (target: CameraBox) => {
      animateCameraTo(target);
    },
    [animateCameraTo],
  );

  const resetCamera = useCallback(() => {
    animateCameraTo(FULL_CAMERA);
  }, [animateCameraTo]);

  const getSvgMetrics = () => {
    const svg = svgRef.current;
    if (!svg) {
      return { left: 0, top: 0, width: BOARD_W, height: BOARD_H };
    }
    const rect = svg.getBoundingClientRect();
    return {
      left: rect.left,
      top: rect.top,
      width: rect.width > 0 ? rect.width : BOARD_W,
      height: rect.height > 0 ? rect.height : BOARD_H,
    };
  };

  const clientToBoard = (clientX: number, clientY: number) => {
    const { left, top, width, height } = getSvgMetrics();
    const cam = cameraRef.current;
    const x = cam.x + ((clientX - left) / width) * cam.w;
    const y = cam.y + ((clientY - top) / height) * cam.h;
    return {
      x: Math.max(0, Math.min(BOARD_W, x)),
      y: Math.max(0, Math.min(BOARD_H, y)),
    };
  };

  const clearLoupeTimer = () => {
    if (loupeTimerRef.current !== null) {
      window.clearTimeout(loupeTimerRef.current);
      loupeTimerRef.current = null;
    }
  };

  const closeLoupe = () => {
    clearLoupeTimer();
    if (loupeActiveRef.current) {
      loupeActiveRef.current = false;
      setLoupePoint(null);
      setBoardLoupeActive(false);
    }
  };

  const activateLoupeAt = (clientX: number, clientY: number) => {
    loupeTimerRef.current = null;
    loupeActiveRef.current = true;
    ignoreNextClickRef.current = true;
    setLoupePoint(clientToBoard(clientX, clientY));
    setBoardLoupeActive(true);
    try {
      navigator.vibrate?.(10);
    } catch {
      // Ignore haptics failures on unsupported devices
    }
  };

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;

    const seedPinch = (touches: TouchList) => {
      cancelCameraAnim();
      setPendingZoomed(null);
      const t0 = touches[0];
      const t1 = touches[1];
      const dist = Math.max(12, Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY));
      const mx = (t0.clientX + t1.clientX) / 2;
      const my = (t0.clientY + t1.clientY) / 2;
      const { left, top, width, height } = getSvgMetrics();
      const cam = cameraRef.current;
      touchGestureRef.current = {
        kind: 'pinch',
        startDist: dist,
        origCam: cam,
        focalBoardX: cam.x + ((mx - left) / width) * cam.w,
        focalBoardY: cam.y + ((my - top) / height) * cam.h,
      };
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length >= 2) {
        e.preventDefault();
        closeLoupe();
        seedPinch(e.touches);
        ignoreNextClickRef.current = true;
      } else if (e.touches.length === 1) {
        const t = e.touches[0];
        const cam = cameraRef.current;
        if (cam.w < BOARD_W - 2) {
          touchGestureRef.current = {
            kind: 'pan',
            moved: false,
            startX: t.clientX,
            startY: t.clientY,
            origCam: cam,
          };
        } else {
          touchGestureRef.current = {
            kind: 'idleTouch',
            moved: false,
            startX: t.clientX,
            startY: t.clientY,
          };
        }
        clearLoupeTimer();
        const holdX = t.clientX;
        const holdY = t.clientY;
        loupeTimerRef.current = window.setTimeout(() => {
          touchGestureRef.current = { kind: 'loupe' };
          activateLoupeAt(holdX, holdY);
        }, LOUPE_HOLD_MS);
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length >= 2) {
        e.preventDefault();
        closeLoupe();
        if (touchGestureRef.current.kind !== 'pinch') {
          seedPinch(e.touches);
          return;
        }
        const g = touchGestureRef.current;
        const t0 = e.touches[0];
        const t1 = e.touches[1];
        const distNow = Math.max(12, Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY));
        const mx = (t0.clientX + t1.clientX) / 2;
        const my = (t0.clientY + t1.clientY) / 2;
        const { left, top, width, height } = getSvgMetrics();
        const nextW = Math.min(BOARD_W, Math.max(480, g.origCam.w * (g.startDist / distNow)));
        const nextH = nextW * (BOARD_H / BOARD_W);
        updateCamera(
          clampCamera({
            x: g.focalBoardX - ((mx - left) / width) * nextW,
            y: g.focalBoardY - ((my - top) / height) * nextH,
            w: nextW,
            h: nextH,
          }),
        );
        ignoreNextClickRef.current = true;
        return;
      }

      if (e.touches.length === 1) {
        const g = touchGestureRef.current;
        const t = e.touches[0];

        if (g.kind === 'loupe' || loupeActiveRef.current) {
          e.preventDefault();
          setLoupePoint(clientToBoard(t.clientX, t.clientY));
          return;
        }

        if (g.kind === 'idleTouch') {
          const dist = Math.hypot(t.clientX - g.startX, t.clientY - g.startY);
          if (dist >= LOUPE_CANCEL_MOVE_PX) {
            clearLoupeTimer();
          }
          if (dist >= 4) {
            e.preventDefault();
            g.moved = true;
          }
          return;
        }

        if (g.kind === 'pan') {
          const dx = t.clientX - g.startX;
          const dy = t.clientY - g.startY;
          const dist = Math.hypot(dx, dy);
          if (dist >= LOUPE_CANCEL_MOVE_PX) {
            clearLoupeTimer();
          }
          if (!g.moved && dist < 8) return;
          clearLoupeTimer();
          cancelCameraAnim();
          setPendingZoomed(null);
          e.preventDefault();
          g.moved = true;
          ignoreNextClickRef.current = true;
          const { width, height } = getSvgMetrics();
          updateCamera(
            clampCamera({
              ...g.origCam,
              x: g.origCam.x - dx * (g.origCam.w / width),
              y: g.origCam.y - dy * (g.origCam.h / height),
            }),
          );
        }
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      clearLoupeTimer();
      if (e.touches.length === 1 && touchGestureRef.current.kind === 'pinch') {
        const cam = cameraRef.current;
        if (cam.w < BOARD_W - 2) {
          touchGestureRef.current = {
            kind: 'pan',
            moved: true,
            startX: e.touches[0].clientX,
            startY: e.touches[0].clientY,
            origCam: cam,
          };
        } else {
          touchGestureRef.current = { kind: 'none' };
        }
        return;
      }
      if (e.touches.length === 0) {
        const g = touchGestureRef.current;
        const hadLoupe = g.kind === 'loupe' || loupeActiveRef.current;
        const hadGesture =
          hadLoupe || g.kind === 'pinch' || (g.kind === 'pan' && g.moved);
        closeLoupe();
        touchGestureRef.current = { kind: 'none' };
        if (hadGesture) {
          ignoreNextClickRef.current = true;
          window.setTimeout(() => {
            ignoreNextClickRef.current = false;
          }, 80);
        }
      }
    };

    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      cancelCameraAnim();
      setPendingZoomed(null);
      const { left, top, width, height } = getSvgMetrics();
      const cam = cameraRef.current;
      const fx = (e.clientX - left) / width;
      const fy = (e.clientY - top) / height;
      const focalX = cam.x + fx * cam.w;
      const focalY = cam.y + fy * cam.h;
      const nextW = Math.min(BOARD_W, Math.max(480, cam.w * Math.exp(e.deltaY * 0.008)));
      const nextH = nextW * (BOARD_H / BOARD_W);
      updateCamera(
        clampCamera({
          x: focalX - fx * nextW,
          y: focalY - fy * nextH,
          w: nextW,
          h: nextH,
        }),
      );
    };

    svg.addEventListener('touchstart', onTouchStart, { passive: false });
    svg.addEventListener('touchmove', onTouchMove, { passive: false });
    svg.addEventListener('touchend', onTouchEnd, { passive: false });
    svg.addEventListener('touchcancel', onTouchEnd, { passive: false });
    svg.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      clearLoupeTimer();
      svg.removeEventListener('touchstart', onTouchStart);
      svg.removeEventListener('touchmove', onTouchMove);
      svg.removeEventListener('touchend', onTouchEnd);
      svg.removeEventListener('touchcancel', onTouchEnd);
      svg.removeEventListener('wheel', onWheel);
    };
  }, []);

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    const holdX = e.clientX;
    const holdY = e.clientY;
    dragRef.current = {
      active: true,
      canPan: cameraRef.current.w < BOARD_W - 2,
      moved: false,
      loupe: false,
      startX: holdX,
      startY: holdY,
      origCam: cameraRef.current,
    };
    clearLoupeTimer();
    loupeTimerRef.current = window.setTimeout(() => {
      if (dragRef.current) {
        dragRef.current.loupe = true;
      }
      activateLoupeAt(holdX, holdY);
    }, LOUPE_HOLD_MS);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.pointerType !== 'mouse') return;
    const drag = dragRef.current;
    if (!drag || !drag.active) return;

    if (drag.loupe || loupeActiveRef.current) {
      setLoupePoint(clientToBoard(e.clientX, e.clientY));
      return;
    }

    const dxScreen = e.clientX - drag.startX;
    const dyScreen = e.clientY - drag.startY;
    const dist = Math.hypot(dxScreen, dyScreen);
    if (dist >= LOUPE_CANCEL_MOVE_PX) {
      clearLoupeTimer();
    }
    if (!drag.canPan || (!drag.moved && dist < 8)) return;
    drag.moved = true;
    cancelCameraAnim();
    setPendingZoomed(null);
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;
    updateCamera(
      clampCamera({
        ...drag.origCam,
        x: drag.origCam.x - dxScreen * (drag.origCam.w / rect.width),
        y: drag.origCam.y - dyScreen * (drag.origCam.h / rect.height),
      }),
    );
  };

  const handlePointerEnd = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.pointerType !== 'mouse') return;
    clearLoupeTimer();
    const hadLoupe = Boolean(dragRef.current?.loupe || loupeActiveRef.current);
    const hadMove = Boolean(dragRef.current?.moved);
    closeLoupe();
    dragRef.current = null;
    if (hadLoupe || hadMove) {
      ignoreNextClickRef.current = true;
      window.setTimeout(() => {
        ignoreNextClickRef.current = false;
      }, 80);
    }
  };

  const isZoomed = pendingZoomed !== null ? pendingZoomed : camera.w < BOARD_W - 2;

  useEffect(() => {
    setBoardZoomed(isZoomed);
  }, [isZoomed, setBoardZoomed]);

  useEffect(() => {
    if (boardZoomResetSeq !== prevResetSeqRef.current) {
      prevResetSeqRef.current = boardZoomResetSeq;
      resetCamera();
    }
  }, [boardZoomResetSeq, resetCamera]);

  useEffect(() => {
    if (boardZoomTarget && boardZoomTarget.seq !== prevZoomTargetSeqRef.current) {
      prevZoomTargetSeqRef.current = boardZoomTarget.seq;
      zoomToCamera(boardZoomTarget.camera);
    }
  }, [boardZoomTarget, zoomToCamera]);

  useEffect(() => {
    return () => {
      clearLoupeTimer();
      cancelCameraAnim();
      loupeActiveRef.current = false;
      setBoardZoomed(false);
      setBoardLoupeActive(false);
    };
  }, [cancelCameraAnim, setBoardLoupeActive, setBoardZoomed]);

  return {
    camera,
    isZoomed,
    loupePoint,
    svgRef,
    ignoreNextClickRef,
    zoomToCamera,
    resetCamera,
    handlePointerDown,
    handlePointerMove,
    handlePointerEnd,
  };
}
