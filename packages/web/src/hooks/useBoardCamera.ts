import React, { useEffect, useRef, useState } from 'react';
import { useTabletopUiStore } from '../store/useTabletopUiStore';
import {
  BOARD_H,
  BOARD_W,
  CameraBox,
  clampCamera,
  FULL_CAMERA,
} from '../utils/boardGeometry';

type TouchGestureState =
  | { kind: 'none' }
  | { kind: 'idleTouch'; moved: boolean; startX: number; startY: number }
  | { kind: 'pan'; moved: boolean; startX: number; startY: number; origCam: CameraBox }
  | {
      kind: 'pinch';
      startDist: number;
      origCam: CameraBox;
      focalBoardX: number;
      focalBoardY: number;
    };

export function useBoardCamera() {
  const [camera, setCamera] = useState<CameraBox>(FULL_CAMERA);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const cameraRef = useRef<CameraBox>(FULL_CAMERA);
  cameraRef.current = camera;

  const dragRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    origCam: CameraBox;
  } | null>(null);
  const touchGestureRef = useRef<TouchGestureState>({ kind: 'none' });
  const ignoreNextClickRef = useRef(false);

  const updateCamera = (next: CameraBox) => {
    cameraRef.current = next;
    setCamera(next);
  };

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;

    const getSvgMetrics = () => {
      const rect = svg.getBoundingClientRect();
      return {
        left: rect.left,
        top: rect.top,
        width: rect.width > 0 ? rect.width : BOARD_W,
        height: rect.height > 0 ? rect.height : BOARD_H,
      };
    };

    const seedPinch = (touches: TouchList) => {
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
        seedPinch(e.touches);
        ignoreNextClickRef.current = true;
      } else if (e.touches.length === 1) {
        const cam = cameraRef.current;
        if (cam.w < BOARD_W - 2) {
          touchGestureRef.current = {
            kind: 'pan',
            moved: false,
            startX: e.touches[0].clientX,
            startY: e.touches[0].clientY,
            origCam: cam,
          };
        } else {
          touchGestureRef.current = {
            kind: 'idleTouch',
            moved: false,
            startX: e.touches[0].clientX,
            startY: e.touches[0].clientY,
          };
        }
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length >= 2) {
        e.preventDefault();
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
        if (g.kind === 'idleTouch') {
          if (Math.hypot(t.clientX - g.startX, t.clientY - g.startY) >= 4) {
            e.preventDefault();
            g.moved = true;
          }
          return;
        }
        if (g.kind === 'pan') {
          const dx = t.clientX - g.startX;
          const dy = t.clientY - g.startY;
          if (!g.moved && Math.hypot(dx, dy) < 8) return;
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
        const hadGesture =
          g.kind === 'pinch' || (g.kind === 'pan' && g.moved);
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
      svg.removeEventListener('touchstart', onTouchStart);
      svg.removeEventListener('touchmove', onTouchMove);
      svg.removeEventListener('touchend', onTouchEnd);
      svg.removeEventListener('touchcancel', onTouchEnd);
      svg.removeEventListener('wheel', onWheel);
    };
  }, []);

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.pointerType !== 'mouse' || cameraRef.current.w >= BOARD_W - 2) return;
    dragRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      origCam: cameraRef.current,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.pointerType !== 'mouse') return;
    const drag = dragRef.current;
    if (!drag || !drag.active || !svgRef.current) return;
    const dxScreen = e.clientX - drag.startX;
    const dyScreen = e.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dxScreen, dyScreen) < 8) return;
    drag.moved = true;
    const rect = svgRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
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
    if (dragRef.current?.moved) {
      ignoreNextClickRef.current = true;
    }
    dragRef.current = null;
  };

  const isZoomed = camera.w < BOARD_W - 2;
  const setBoardZoomed = useTabletopUiStore((s) => s.setBoardZoomed);

  useEffect(() => {
    setBoardZoomed(isZoomed);
  }, [isZoomed, setBoardZoomed]);

  useEffect(() => {
    return () => setBoardZoomed(false);
  }, [setBoardZoomed]);

  return {
    camera,
    isZoomed,
    svgRef,
    ignoreNextClickRef,
    handlePointerDown,
    handlePointerMove,
    handlePointerEnd,
  };
}
