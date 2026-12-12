import React, { useEffect, useRef, useState } from 'react';
import { STANDARD_PROJECTS_BY_ID, THARSIS_BOARD } from '@maaars/cards';
import {
  buildDefaultPayment,
  evaluateAwardValue,
  evaluateMilestoneValue,
  getEffectiveStandardProjectCost,
  getNeighbors,
  getNextAwardCost,
  getPaymentCapabilities,
  HexState,
  isCityTileKind,
  PlayerColor,
  PlayerCommand,
  PlayerView,
} from '@maaars/engine';
import { buildWsrvAssetUrl, TABLETOP_ASSET_URLS } from '../utils/tabletopAssets';
import { viewToQueryState } from '../utils/viewHelpers';
import { PLAYER_COLOR_HEX } from './ResourceIcons';

const BOARD_W = 1773;
const BOARD_H = 1500;
const ROW_COUNTS = [5, 6, 7, 8, 9, 8, 7, 6, 5];

// Calibrated sub-pixel Mars hex geometry for the 1773x1500 original Tharsis board
const HEX_DX = 117.83;
const HEX_DY = 102.16;
const HEX_RX = HEX_DX / Math.sqrt(3);
const HEX_RY = HEX_DY / 1.5;
const MARS_CX = 886.4;
const MARS_CY = 746.34;

const TILE_INTRINSICS: Record<
  'ocean' | 'greenery' | 'city' | 'special',
  { url: string; fetchW: number; w: number; h: number; cx: number; cy: number; iw: number; ih: number }
> = {
  ocean: {
    url: TABLETOP_ASSET_URLS.oceanTile,
    fetchW: 260,
    w: 1073,
    h: 1156,
    cx: 528.5,
    cy: 582.0,
    iw: 798,
    ih: 921,
  },
  greenery: {
    url: TABLETOP_ASSET_URLS.greeneryTile,
    fetchW: 200,
    w: 97,
    h: 111,
    cx: 48.5,
    cy: 55.5,
    iw: 95,
    ih: 111,
  },
  city: {
    url: TABLETOP_ASSET_URLS.cityTile,
    fetchW: 220,
    w: 196,
    h: 219,
    cx: 98.0,
    cy: 109.0,
    iw: 180,
    ih: 206,
  },
  special: {
    url: TABLETOP_ASSET_URLS.specialTile,
    fetchW: 240,
    w: 407,
    h: 446,
    cx: 199.0,
    cy: 224.5,
    iw: 375,
    ih: 428,
  },
};

const STANDARD_PROJECT_SLOTS: Array<{ id: string; y: number }> = [
  { id: 'sell_patents', y: 855 },
  { id: 'power_plant', y: 915 },
  { id: 'asteroid', y: 975 },
  { id: 'aquifer', y: 1033 },
  { id: 'greenery', y: 1091 },
  { id: 'city', y: 1148 },
];

const MILESTONE_SLOTS: Array<{ id: string; x: number }> = [
  { id: 'terraformer', x: 103 },
  { id: 'mayor', x: 258 },
  { id: 'gardener', x: 413 },
  { id: 'builder', x: 568 },
  { id: 'planner', x: 723 },
];
const MILESTONE_CLAIM_ORDER_X = [246, 289, 332];

const AWARD_SLOTS: Array<{ id: string; x: number }> = [
  { id: 'landlord', x: 908 },
  { id: 'banker', x: 1063 },
  { id: 'scientist', x: 1218 },
  { id: 'thermalist', x: 1373 },
  { id: 'miner', x: 1528 },
];
const AWARD_FUND_ORDER_X = [1086, 1131, 1177];

interface CameraBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

const FULL_CAMERA: CameraBox = { x: 0, y: 0, w: BOARD_W, h: BOARD_H };

function clampCamera(cam: CameraBox): CameraBox {
  const w = Math.min(BOARD_W, Math.max(480, cam.w));
  if (w >= BOARD_W - 6) return FULL_CAMERA;
  const h = w * (BOARD_H / BOARD_W);
  const x = Math.max(0, Math.min(BOARD_W - w, cam.x));
  const y = Math.max(0, Math.min(BOARD_H - h, cam.y));
  return { x, y, w, h };
}

function hexPolygonPoints(cx: number, cy: number, rx: number, ry = rx): string {
  const pts: string[] = [];
  for (let i = 0; i < 6; i++) {
    const angle = (Math.PI / 180) * (60 * i - 30);
    pts.push(
      `${(cx + rx * Math.cos(angle)).toFixed(1)},${(cy + ry * Math.sin(angle)).toFixed(1)}`,
    );
  }
  return pts.join(' ');
}

function getTrTrackPos(n: number): { x: number; y: number } {
  const slot = (((n - 1) % 100) + 100) % 100 + 1;
  if (slot === 100) return { x: 40, y: 1466 };
  if (slot === 25) return { x: 40, y: 35 };
  if (slot === 50) return { x: 1732, y: 35 };
  if (slot === 75) return { x: 1732, y: 1466 };
  if (slot <= 24) {
    return { x: 40, y: 1409 - (slot - 1) * (1317 / 23) };
  }
  if (slot <= 49) {
    return { x: 108 + (slot - 26) * (1556 / 23), y: 35 };
  }
  if (slot <= 74) {
    return { x: 1732, y: 92 + (slot - 51) * (1317.5 / 23) };
  }
  return { x: 1664 - (slot - 76) * (1556 / 23), y: 1466 };
}

function renderPlayerCubeSvg(
  cx: number,
  cy: number,
  size: number,
  color: PlayerColor | 'neutral',
  key: string,
  title?: string,
) {
  const half = size / 2;
  const x = cx - half;
  const y = cy - half;
  const rx = 3;
  const palette = PLAYER_COLOR_HEX[color];
  return (
    <g key={key} style={{ pointerEvents: 'none' }}>
      {title && <title>{title}</title>}
      <rect
        x={x + 1.5}
        y={y + 2.5}
        width={size}
        height={size}
        rx={rx}
        fill="rgba(0,0,0,0.72)"
      />
      <rect
        x={x}
        y={y}
        width={size}
        height={size}
        rx={rx}
        fill={`url(#player-cube-grad-${color})`}
        stroke={palette.edge}
        strokeWidth={1.1}
      />
      <path
        d={`M ${x + 1.5} ${y + size * 0.55} L ${x + 1.5} ${y + 1.5} L ${x + size * 0.65} ${y + 1.5}`}
        fill="none"
        stroke="rgba(255,255,255,0.75)"
        strokeWidth={0.9}
      />
      <path
        d={`M ${x + size - 1.5} ${y + 3} L ${x + size - 1.5} ${y + size - 1.5} L ${x + 3} ${y + size - 1.5}`}
        fill="none"
        stroke={palette.shadow}
        strokeWidth={1.2}
      />
    </g>
  );
}

function renderWhiteGlobalCubeSvg(
  cx: number,
  cy: number,
  size: number,
  testId: string,
  title: string,
  rotationDeg?: number,
) {
  const half = size / 2;
  const x = cx - half;
  const y = cy - half;
  return (
    <g
      style={{ pointerEvents: 'none' }}
      data-testid={testId}
      transform={
        rotationDeg !== undefined
          ? `rotate(${rotationDeg.toFixed(2)} ${cx.toFixed(1)} ${cy.toFixed(1)})`
          : undefined
      }
    >
      <title>{title}</title>
      <rect
        x={x + 2}
        y={y + 3}
        width={size}
        height={size}
        rx={5}
        fill="rgba(0,0,0,0.68)"
      />
      <rect
        x={x}
        y={y}
        width={size}
        height={size}
        rx={5}
        fill="rgba(255, 255, 255, 0.72)"
        stroke="#ffffff"
        strokeWidth={1.4}
      />
      <path
        d={`M ${x + size - 2.5} ${y + 3.5} L ${x + size - 2.5} ${y + size - 2.5} L ${x + 3.5} ${y + size - 2.5}`}
        fill="none"
        stroke="rgba(148, 163, 184, 0.75)"
        strokeWidth={1.6}
      />
      <polygon
        points={`${x + 2.5},${y + 2.5} ${x + size - 3.5},${y + 2.5} ${x + 2.5},${y + size * 0.58}`}
        fill="rgba(255, 255, 255, 0.65)"
      />
    </g>
  );
}

export const MarsBoardStage: React.FC<{
  view: PlayerView;
  canAct: boolean;
  onCommand: (cmd: PlayerCommand) => void;
}> = ({ view, canAct, onCommand }) => {
  const [hoveredHex, setHoveredHex] = useState<HexState | null>(null);
  const [bgStage, setBgStage] = useState<'wsrv' | 'direct' | 'vector'>('wsrv');
  const [camera, setCamera] = useState<CameraBox>(FULL_CAMERA);

  const cameraRef = useRef<CameraBox>(FULL_CAMERA);
  cameraRef.current = camera;

  const updateCamera = (next: CameraBox) => {
    cameraRef.current = next;
    setCamera(next);
  };

  const dragRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    origCam: CameraBox;
  } | null>(null);
  const touchGestureRef = useRef<
    | { kind: 'none' }
    | { kind: 'pan'; moved: boolean; startX: number; startY: number; origCam: CameraBox }
    | { kind: 'pinch'; startDist: number; origCam: CameraBox; focalBoardX: number; focalBoardY: number }
  >({ kind: 'none' });
  const ignoreNextClickRef = useRef(false);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const queryState = viewToQueryState(view);
  const viewer = view.players.find((p) => p.id === view.viewerId);

  const selectSpacePrompt =
    view.pendingPrompt?.kind === 'selectSpace' &&
    view.pendingPrompt.playerId === view.viewerId
      ? view.pendingPrompt
      : null;

  const validSet = new Set(selectSpacePrompt?.validSpaceIds ?? []);
  const marsHexes = view.spaces.filter((s) => s.spaceType !== 'colony');
  const phobos = view.spaces.find((s) => s.id === 'c02');
  const ganymede = view.spaces.find((s) => s.id === 'c01');

  const getPlayerColor = (ownerId: string): PlayerColor | 'neutral' => {
    if (ownerId === 'neutral') return 'neutral';
    return view.players.find((pl) => pl.id === ownerId)?.color ?? 'neutral';
  };

  const boardImgUrl =
    bgStage === 'wsrv'
      ? buildWsrvAssetUrl(TABLETOP_ASSET_URLS.tharsisBoard, 1773, 88)
      : TABLETOP_ASSET_URLS.tharsisBoard;

  const tileHref = (url: string, width: number) =>
    bgStage === 'wsrv' ? buildWsrvAssetUrl(url, width, 88) : url;

  // Oxygen 0..14 marker coordinate & curve angle
  const o2AngleDeg = -132.8 + view.globals.oxygen * (85.2 / 14);
  const o2Angle = (o2AngleDeg * Math.PI) / 180;
  const o2X = 886.4 + 597 * Math.cos(o2Angle);
  const o2Y = 771.6 + 597 * Math.sin(o2Angle);

  // Thermometer -30..+8 coordinate
  const tempY =
    view.globals.temperature <= -30
      ? 1130.5
      : 1063.0 - ((view.globals.temperature + 28) / 2) * 44.18;

  const oceansRemaining = Math.max(0, 9 - view.globals.oceansPlaced);
  const milestonesClaimed = view.milestones.filter((m) => m.claimedBy !== null).length;
  const awardCost = getNextAwardCost(queryState);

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
          touchGestureRef.current = { kind: 'none' };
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
        const clamped = clampCamera({
          x: g.focalBoardX - ((mx - left) / width) * nextW,
          y: g.focalBoardY - ((my - top) / height) * nextH,
          w: nextW,
          h: nextH,
        });
        updateCamera(clamped);
        ignoreNextClickRef.current = true;
        return;
      }

      if (e.touches.length === 1 && touchGestureRef.current.kind === 'pan') {
        const g = touchGestureRef.current;
        const t = e.touches[0];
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
        const hadGesture =
          touchGestureRef.current.kind === 'pinch' ||
          (touchGestureRef.current.kind === 'pan' && touchGestureRef.current.moved);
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
    const scaleX = drag.origCam.w / rect.width;
    const scaleY = drag.origCam.h / rect.height;
    updateCamera(
      clampCamera({
        ...drag.origCam,
        x: drag.origCam.x - dxScreen * scaleX,
        y: drag.origCam.y - dyScreen * scaleY,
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

  const handleHexActivate = (hex: HexState) => {
    if (ignoreNextClickRef.current) {
      ignoreNextClickRef.current = false;
      return;
    }
    const isTarget = validSet.has(hex.id);
    if (isTarget && selectSpacePrompt && viewer) {
      onCommand({
        type: 'RESPOND_PROMPT',
        playerId: viewer.id,
        promptId: selectSpacePrompt.id,
        spaceId: hex.id,
      });
    } else {
      setHoveredHex((prev) => (prev?.id === hex.id ? null : hex));
    }
  };

  const renderTileImage = (
    kind: 'ocean' | 'greenery' | 'city' | 'special',
    cx: number,
    cy: number,
    rx: number,
    ry: number,
  ) => {
    const spec = TILE_INTRINSICS[kind];
    const targetW = Math.sqrt(3) * rx;
    const targetH = 2 * ry;
    const imgW = targetW * (spec.w / spec.iw);
    const imgH = targetH * (spec.h / spec.ih);
    const imgX = cx - (spec.cx / spec.w) * imgW;
    const imgY = cy - (spec.cy / spec.h) * imgH;
    return (
      <image
        href={tileHref(spec.url, spec.fetchW)}
        x={imgX}
        y={imgY}
        width={imgW}
        height={imgH}
        preserveAspectRatio="none"
      />
    );
  };

  const renderTileOverlay = (hex: HexState, cx: number, cy: number, rx: number, ry = rx) => {
    const clipId = `hex-clip-${hex.id}`;
    const color = hex.tile ? getPlayerColor(hex.tile.ownerId) : 'neutral';

    return (
      <>
        <defs>
          <clipPath id={clipId}>
            <polygon points={hexPolygonPoints(cx, cy, rx - 0.8, ry - 0.8)} />
          </clipPath>
        </defs>

        {hex.tile?.kind === 'ocean' && (
          <g clipPath={`url(#${clipId})`} style={{ pointerEvents: 'none' }}>
            <polygon points={hexPolygonPoints(cx, cy, rx - 0.8, ry - 0.8)} fill="#0369a1" />
            {bgStage !== 'vector' && renderTileImage('ocean', cx, cy, rx, ry)}
          </g>
        )}

        {hex.tile?.kind === 'greenery' && (
          <g style={{ pointerEvents: 'none' }}>
            <g clipPath={`url(#${clipId})`}>
              <polygon points={hexPolygonPoints(cx, cy, rx - 0.8, ry - 0.8)} fill="#15803d" />
              {bgStage !== 'vector' && renderTileImage('greenery', cx, cy, rx, ry)}
            </g>
            {renderPlayerCubeSvg(cx, cy, 28, color, `own-${hex.id}`)}
          </g>
        )}

        {hex.tile && isCityTileKind(hex.tile.kind) && (
          <g style={{ pointerEvents: 'none' }}>
            <g clipPath={`url(#${clipId})`}>
              <polygon
                points={hexPolygonPoints(cx, cy, rx - 0.8, ry - 0.8)}
                fill={hex.tile.kind === 'capital' ? '#ca8a04' : '#475569'}
              />
              {bgStage !== 'vector' && renderTileImage('city', cx, cy, rx, ry)}
            </g>
            {hex.tile.kind === 'capital' && (
              <polygon
                points={hexPolygonPoints(cx, cy, rx - 2.5, ry - 2.5)}
                fill="none"
                stroke="#facc15"
                strokeWidth={4}
              />
            )}
            {renderPlayerCubeSvg(cx, cy, 28, color, `own-${hex.id}`)}
          </g>
        )}

        {hex.tile &&
          hex.tile.kind !== 'ocean' &&
          hex.tile.kind !== 'greenery' &&
          !isCityTileKind(hex.tile.kind) && (
            <g style={{ pointerEvents: 'none' }}>
              <g clipPath={`url(#${clipId})`}>
                <polygon points={hexPolygonPoints(cx, cy, rx - 0.8, ry - 0.8)} fill="#92400e" />
                {bgStage !== 'vector' && renderTileImage('special', cx, cy, rx, ry)}
              </g>
              <rect
                x={cx - 42}
                y={cy + 20}
                width={84}
                height={18}
                rx={4}
                fill="rgba(9,9,11,0.85)"
                stroke="#fde68a"
                strokeWidth={1.2}
              />
              <text
                x={cx}
                y={cy + 33}
                textAnchor="middle"
                fontSize="11"
                fontWeight="800"
                fill="#fef3c7"
              >
                {hex.tile.kind.replace(/_/g, ' ').slice(0, 10).toUpperCase()}
              </text>
              {renderPlayerCubeSvg(cx + 24, cy - 22, 24, color, `own-${hex.id}`)}
            </g>
          )}
      </>
    );
  };

  const hoveredAdjOceans = hoveredHex
    ? getNeighbors(queryState, hoveredHex).filter((n) => n.tile?.kind === 'ocean').length
    : 0;

  // Group players sharing the same TR slot so markers stagger cleanly without overlapping
  const playersByTr = new Map<number, typeof view.players>();
  for (const p of view.players) {
    const slot = (((p.tr - 1) % 100) + 100) % 100 + 1;
    const list = playersByTr.get(slot) ?? [];
    list.push(p);
    playersByTr.set(slot, list);
  }
  const genPos = getTrTrackPos(view.generation);

  return (
    <main className="relative flex h-full w-full items-center justify-center overflow-hidden bg-[#040308]">
      {/* Reliable image preloader to drive wsrv -> direct -> vector fallback */}
      {bgStage !== 'vector' && (
        <img
          src={boardImgUrl}
          alt="Original Tharsis Board"
          onError={() =>
            setBgStage((prev) => (prev === 'wsrv' ? 'direct' : 'vector'))
          }
          className="pointer-events-none absolute h-px w-px opacity-0"
        />
      )}

      {/* Floating Top-Left HUD (Prompt Status or Hovered Hex Inspector) */}
      {(selectSpacePrompt || hoveredHex) && (
        <div className="pointer-events-none absolute left-2 top-2 z-20 max-w-[68%] rounded-lg border border-zinc-700/80 bg-zinc-950/88 px-2.5 py-1.5 text-xs shadow-xl backdrop-blur-md">
          {selectSpacePrompt && (
            <div className="animate-pulse font-display text-[11px] font-black uppercase tracking-wide text-amber-300 sm:text-xs">
              {selectSpacePrompt.title}
            </div>
          )}
          {hoveredHex && (
            <div className="font-mono text-[10.5px] text-zinc-200 sm:text-[11px]">
              <strong className="text-amber-200">
                {hoveredHex.label ?? `Hex (${hoveredHex.row + 1},${hoveredHex.col + 1})`}
              </strong>
              {hoveredHex.bonuses.length > 0 ? ` · Bonus: ${hoveredHex.bonuses.join('+')}` : ''}
              {hoveredAdjOceans > 0 ? ` · +${hoveredAdjOceans * 2} M€ adj. ocean` : ''}
              {hoveredHex.tile ? ` · Tile: ${hoveredHex.tile.kind}` : ''}
            </div>
          )}
        </div>
      )}

      {/* Main Board SVG Container (Original 1773x1500 Coordinate System) */}
      <svg
        ref={svgRef}
        viewBox={`${camera.x} ${camera.y} ${camera.w} ${camera.h}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        style={{ touchAction: camera.w < BOARD_W - 2 ? 'none' : 'pan-y' }}
        className={`h-full w-full select-none ${camera.w < BOARD_W - 2 ? 'cursor-grab active:cursor-grabbing' : ''}`}
      >
        <defs>
          <radialGradient id="marsFallbackGrad" cx="42%" cy="38%" r="60%">
            <stop offset="0%" stopColor="#cf6747" />
            <stop offset="58%" stopColor="#9c3f27" />
            <stop offset="100%" stopColor="#3c1109" />
          </radialGradient>
          {(Object.keys(PLAYER_COLOR_HEX) as Array<PlayerColor | 'neutral'>).map((clr) => {
            const pal = PLAYER_COLOR_HEX[clr];
            return (
              <linearGradient
                key={clr}
                id={`player-cube-grad-${clr}`}
                x1="0%"
                y1="0%"
                x2="100%"
                y2="100%"
              >
                <stop offset="0%" stopColor={pal.light} />
                <stop offset="48%" stopColor={pal.glass} />
                <stop offset="100%" stopColor={pal.shadow} />
              </linearGradient>
            );
          })}
        </defs>

        {bgStage !== 'vector' ? (
          <image
            href={boardImgUrl}
            x={0}
            y={0}
            width={BOARD_W}
            height={BOARD_H}
            preserveAspectRatio="xMidYMid meet"
          />
        ) : (
          <g>
            <rect x={0} y={0} width={BOARD_W} height={BOARD_H} fill="#07070d" />
            <circle
              cx={MARS_CX}
              cy={MARS_CY}
              r={550}
              fill="url(#marsFallbackGrad)"
              stroke="#e07a5f"
              strokeWidth={4}
            />
          </g>
        )}

        {/* 1. Phobos Space Haven (c02) */}
        {phobos && (() => {
          const isTarget = validSet.has(phobos.id);
          const isHovered = hoveredHex?.id === phobos.id;
          return (
            <g
              key={phobos.id}
              onClick={() => handleHexActivate(phobos)}
              onMouseEnter={() => setHoveredHex(phobos)}
              onMouseLeave={() => setHoveredHex(null)}
              className="cursor-pointer"
            >
              <circle
                cx={289.5}
                cy={236}
                r={71.5}
                fill={
                  isTarget
                    ? 'rgba(250, 204, 21, 0.28)'
                    : isHovered
                      ? 'rgba(255, 255, 255, 0.14)'
                      : 'transparent'
                }
                stroke={
                  isTarget
                    ? '#fde047'
                    : isHovered
                      ? '#ffffff'
                      : bgStage === 'vector'
                        ? '#94a3b8'
                        : 'transparent'
                }
                strokeWidth={isTarget ? 5 : 2.5}
              />
              {phobos.tile && renderTileOverlay(phobos, 289.5, 236, 66, 66)}
            </g>
          );
        })()}

        {/* 2. Ganymede Colony (c01) */}
        {ganymede && (() => {
          const isTarget = validSet.has(ganymede.id);
          const isHovered = hoveredHex?.id === ganymede.id;
          return (
            <g
              key={ganymede.id}
              onClick={() => handleHexActivate(ganymede)}
              onMouseEnter={() => setHoveredHex(ganymede)}
              onMouseLeave={() => setHoveredHex(null)}
              className="cursor-pointer"
            >
              <polygon
                points={hexPolygonPoints(257, 619, 69, 69)}
                fill={
                  isTarget
                    ? 'rgba(250, 204, 21, 0.28)'
                    : isHovered
                      ? 'rgba(255, 255, 255, 0.14)'
                      : 'transparent'
                }
                stroke={
                  isTarget
                    ? '#fde047'
                    : isHovered
                      ? '#ffffff'
                      : bgStage === 'vector'
                        ? '#94a3b8'
                        : 'transparent'
                }
                strokeWidth={isTarget ? 5 : 2.5}
              />
              {ganymede.tile && renderTileOverlay(ganymede, 257, 619, 68, 68)}
            </g>
          );
        })()}

        {/* 3. All 61 Mars Surface Hexes */}
        {marsHexes.map((hex) => {
          const cnt = ROW_COUNTS[hex.row];
          const cy = MARS_CY + (hex.row - 4) * HEX_DY;
          const cx = MARS_CX + (hex.col - (cnt - 1) / 2) * HEX_DX;
          const isTarget = validSet.has(hex.id);
          const isHovered = hoveredHex?.id === hex.id;

          return (
            <g
              key={hex.id}
              data-hex-id={hex.id}
              onMouseEnter={() => setHoveredHex(hex)}
              onMouseLeave={() => setHoveredHex(null)}
              onClick={() => handleHexActivate(hex)}
              className="cursor-pointer"
            >
              {hex.tile ? (
                renderTileOverlay(hex, cx, cy, HEX_RX, HEX_RY)
              ) : (
                <polygon
                  points={hexPolygonPoints(cx, cy, HEX_RX - 0.8, HEX_RY - 0.8)}
                  fill={
                    isTarget
                      ? 'rgba(250, 204, 21, 0.28)'
                      : isHovered
                        ? 'rgba(255, 255, 255, 0.14)'
                        : 'transparent'
                  }
                  stroke={
                    isTarget
                      ? '#fde047'
                      : isHovered
                        ? 'rgba(255,255,255,0.8)'
                        : bgStage === 'vector'
                          ? hex.spaceType === 'ocean'
                            ? '#38bdf8'
                            : 'rgba(255,255,255,0.28)'
                          : 'transparent'
                  }
                  strokeWidth={isTarget ? 5.5 : 2.5}
                />
              )}

              {/* Land Claim Marker Cube */}
              {!hex.tile &&
                hex.claimedBy &&
                renderPlayerCubeSvg(
                  cx,
                  cy,
                  28,
                  getPlayerColor(hex.claimedBy),
                  `claim-${hex.id}`,
                  'Land Claim',
                )}
            </g>
          );
        })}

        {/* 4. Ocean Supply Reserve & Larger White Cube (0 - 9) */}
        {view.globals.oceansPlaced > 0 && (
          <g style={{ pointerEvents: 'none' }}>
            <circle cx={1413} cy={188} r={34} fill="#0369a1" />
            <text
              x={1413}
              y={202}
              textAnchor="middle"
              fontSize="40"
              fontWeight="900"
              fill={oceansRemaining === 0 ? '#86efac' : '#facc15'}
            >
              {oceansRemaining}
            </text>
          </g>
        )}
        {renderWhiteGlobalCubeSvg(
          1413,
          188,
          46,
          'board-ocean-marker',
          `Oceans: ${view.globals.oceansPlaced}/9 (${oceansRemaining} remaining)`,
        )}

        {/* 5. Curved Oxygen White Cube (0% - 14%) */}
        {renderWhiteGlobalCubeSvg(
          o2X,
          o2Y,
          44,
          'board-oxygen-marker',
          `Oxygen: ${view.globals.oxygen}%`,
          o2AngleDeg + 90,
        )}

        {/* 6. Vertical Thermometer White Cube (-30°C to +8°C) */}
        {renderWhiteGlobalCubeSvg(
          1578,
          tempY,
          44,
          'board-temp-marker',
          `Temperature: ${view.globals.temperature}°C`,
        )}

        {/* 7. Printed Standard Projects (6 Rows, pure transparent hitboxes) */}
        {STANDARD_PROJECT_SLOTS.map(({ id, y }) => {
          const sp = STANDARD_PROJECTS_BY_ID[id];
          if (!sp) return null;
          const effCost = viewer
            ? getEffectiveStandardProjectCost(queryState, viewer.id, sp.id)
            : sp.cost;
          const caps = viewer
            ? getPaymentCapabilities(queryState, viewer.id, { cost: effCost })
            : null;
          const isSellPatents = sp.id === 'sell_patents';
          const legal = Boolean(
            canAct &&
              !view.pendingPrompt &&
              viewer &&
              view.phase === 'ACTION_PHASE' &&
              (isSellPatents
                ? (view.viewerPrivate?.hand.length ?? 0) > 0
                : (caps?.maxSpendable ?? 0) >= effCost) &&
              !(sp.id === 'aquifer' && view.globals.oceansPlaced >= 9) &&
              !(sp.id === 'asteroid' && view.globals.temperature >= 8),
          );

          return (
            <g
              key={sp.id}
              role="button"
              aria-label={`Standard Project: ${sp.name}`}
              onClick={() => {
                if (!legal || !viewer || ignoreNextClickRef.current) return;
                onCommand({
                  type: 'STANDARD_PROJECT',
                  playerId: viewer.id,
                  projectId: sp.id,
                  payment: isSellPatents
                    ? undefined
                    : buildDefaultPayment(queryState, viewer.id, { cost: effCost }),
                });
              }}
              className={legal ? 'cursor-pointer' : 'cursor-default'}
            >
              <title>
                {sp.name} ({isSellPatents ? '+1 M€/card' : `${effCost} M€`}) — {sp.description}
              </title>
              <rect
                x={115}
                y={y}
                width={252}
                height={50}
                rx={6}
                fill="transparent"
                stroke="transparent"
                strokeWidth={0}
              />
            </g>
          );
        })}

        {/* 8. Printed Milestones (5 Slots) */}
        {!view.options.soloMode &&
          MILESTONE_SLOTS.map(({ id, x }) => {
            const def = THARSIS_BOARD.milestones.find((m) => m.id === id);
            const stateEntry = view.milestones.find((ms) => ms.id === id);
            if (!def || !stateEntry) return null;
            const evalMe = viewer
              ? evaluateMilestoneValue(queryState, viewer.id, def.id)
              : null;
            const claimable = Boolean(
              canAct &&
                !view.pendingPrompt &&
                view.phase === 'ACTION_PHASE' &&
                !stateEntry.claimedBy &&
                milestonesClaimed < 3 &&
                evalMe?.eligible &&
                viewer &&
                getPaymentCapabilities(queryState, viewer.id, { cost: 8 }).maxSpendable >= 8,
            );
            const claimedOrderIdx = stateEntry.claimedBy
              ? view.milestones
                  .filter((ms) => ms.claimedBy !== null)
                  .findIndex((ms) => ms.id === def.id)
              : -1;

            return (
              <g
                key={def.id}
                role="button"
                aria-label={`Milestone: ${def.name}`}
                onClick={() => {
                  if (!claimable || !viewer || ignoreNextClickRef.current) return;
                  onCommand({
                    type: 'CLAIM_MILESTONE',
                    playerId: viewer.id,
                    milestoneId: def.id,
                    payment: buildDefaultPayment(queryState, viewer.id, { cost: 8 }),
                  });
                }}
                className={claimable ? 'cursor-pointer' : 'cursor-default'}
              >
                <title>
                  {def.name}: {def.description}
                  {evalMe ? ` (Yours: ${evalMe.value}/${evalMe.target})` : ''}
                </title>
                <rect
                  x={x}
                  y={1340}
                  width={143}
                  height={84}
                  rx={6}
                  fill="transparent"
                  stroke="transparent"
                  strokeWidth={0}
                />
                {stateEntry.claimedBy && (
                  <>
                    {renderPlayerCubeSvg(
                      x + 118,
                      1362,
                      26,
                      getPlayerColor(stateEntry.claimedBy),
                      `ms-plaque-${def.id}`,
                    )}
                    {claimedOrderIdx >= 0 &&
                      claimedOrderIdx < MILESTONE_CLAIM_ORDER_X.length &&
                      renderPlayerCubeSvg(
                        MILESTONE_CLAIM_ORDER_X[claimedOrderIdx],
                        1306,
                        24,
                        getPlayerColor(stateEntry.claimedBy),
                        `ms-order-${def.id}`,
                      )}
                  </>
                )}
              </g>
            );
          })}

        {/* 9. Printed Awards (5 Slots) */}
        {!view.options.soloMode &&
          AWARD_SLOTS.map(({ id, x }) => {
            const def = THARSIS_BOARD.awards.find((a) => a.id === id);
            const entry = view.awards.find((aw) => aw.id === id);
            if (!def || !entry) return null;
            const leader = [...view.players].sort(
              (p1, p2) =>
                evaluateAwardValue(queryState, p2.id, def.id) -
                evaluateAwardValue(queryState, p1.id, def.id),
            )[0];
            const canFund = Boolean(
              canAct &&
                !view.pendingPrompt &&
                view.phase === 'ACTION_PHASE' &&
                awardCost !== null &&
                !entry.fundedBy &&
                viewer &&
                getPaymentCapabilities(queryState, viewer.id, { cost: awardCost }).maxSpendable >=
                  awardCost,
            );
            const fundedOrderIdx = entry.fundedBy
              ? view.awards
                  .filter((aw) => aw.fundedBy !== null)
                  .findIndex((aw) => aw.id === def.id)
              : -1;

            return (
              <g
                key={def.id}
                role="button"
                aria-label={`Award: ${def.name}`}
                onClick={() => {
                  if (!canFund || !viewer || awardCost === null || ignoreNextClickRef.current) {
                    return;
                  }
                  onCommand({
                    type: 'FUND_AWARD',
                    playerId: viewer.id,
                    awardId: def.id,
                    payment: buildDefaultPayment(queryState, viewer.id, { cost: awardCost }),
                  });
                }}
                className={canFund ? 'cursor-pointer' : 'cursor-default'}
              >
                <title>
                  {def.name}: {def.description} (Leader: {leader?.name} ·{' '}
                  {leader ? evaluateAwardValue(queryState, leader.id, def.id) : 0})
                </title>
                <rect
                  x={x}
                  y={1340}
                  width={146}
                  height={84}
                  rx={6}
                  fill="transparent"
                  stroke="transparent"
                  strokeWidth={0}
                />
                {entry.fundedBy && (
                  <>
                    {renderPlayerCubeSvg(
                      x + 120,
                      1362,
                      26,
                      getPlayerColor(entry.fundedBy),
                      `aw-plaque-${def.id}`,
                    )}
                    {fundedOrderIdx >= 0 &&
                      fundedOrderIdx < AWARD_FUND_ORDER_X.length &&
                      renderPlayerCubeSvg(
                        AWARD_FUND_ORDER_X[fundedOrderIdx],
                        1299,
                        24,
                        getPlayerColor(entry.fundedBy),
                        `aw-order-${def.id}`,
                      )}
                  </>
                )}
              </g>
            );
          })}

        {/* 10. Perimeter TR Marker Cubes & Generation Marker Cube */}
        <g style={{ pointerEvents: 'none' }} data-testid="board-gen-marker">
          <title>Generation {view.generation}</title>
          <rect
            x={genPos.x - 15}
            y={genPos.y - 15}
            width={34}
            height={34}
            rx={5}
            fill="rgba(0,0,0,0.6)"
          />
          <rect
            x={genPos.x - 17}
            y={genPos.y - 17}
            width={34}
            height={34}
            rx={5}
            fill="rgba(255, 255, 255, 0.72)"
            stroke="#facc15"
            strokeWidth={1.6}
          />
          <text
            x={genPos.x}
            y={genPos.y + 5}
            textAnchor="middle"
            fontSize="14"
            fontWeight="900"
            fill="#09090b"
          >
            G{view.generation}
          </text>
        </g>

        {Array.from(playersByTr.entries()).map(([slot, group]) => {
          const base = getTrTrackPos(slot);
          const offsets: Array<[number, number]> =
            group.length === 1
              ? [[0, 0]]
              : [
                  [-8, -8],
                  [8, -8],
                  [-8, 8],
                  [8, 8],
                ];
          return group.map((p, idx) => {
            const [ox, oy] = offsets[idx % offsets.length];
            const isGenCollision =
              (((view.generation - 1) % 100) + 100) % 100 + 1 === slot;
            const shiftY = isGenCollision ? 12 : 0;
            return renderPlayerCubeSvg(
              base.x + ox,
              base.y + oy + shiftY,
              group.length > 1 ? 20 : 25,
              p.color,
              `tr-cube-${p.id}`,
              `${p.name}: TR ${p.tr}`,
            );
          });
        })}
      </svg>
    </main>
  );
};
