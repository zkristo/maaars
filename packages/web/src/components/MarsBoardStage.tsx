import React, { useRef, useState } from 'react';
import { STANDARD_PROJECTS_BY_ID, THARSIS_BOARD } from '@maaars/cards';
import {
  buildDefaultPayment,
  evaluateAwardValue,
  evaluateMilestoneValue,
  getEffectiveStandardProjectCost,
  getGreeneryPlantCost,
  getNeighbors,
  getNextAwardCost,
  getPaymentCapabilities,
  HexState,
  isCityTileKind,
  PlayerColor,
  PlayerCommand,
  PlayerView,
} from '@maaars/engine';
import { Maximize2, Minimize2, ZoomIn, ZoomOut } from 'lucide-react';
import { buildWsrvAssetUrl, TABLETOP_ASSET_URLS } from '../utils/tabletopAssets';
import { viewToQueryState } from '../utils/viewHelpers';
import { PLAYER_COLOR_HEX } from './ResourceIcons';

const BOARD_W = 1773;
const BOARD_H = 1500;
const ROW_COUNTS = [5, 6, 7, 8, 9, 8, 7, 6, 5];

// Exact Mars hex geometry calibrated to the 1773x1500 original Tharsis board
const HEX_R = 68.6;
const HEX_DX = Math.sqrt(3) * HEX_R;
const HEX_DY = 1.5 * HEX_R;
const MARS_CX = 885.5;
const MARS_CY = 748.5;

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
const MARS_ZOOM_CAMERA: CameraBox = { x: 205, y: 120, w: 1370, h: 1120 };

function clampCamera(cam: CameraBox): CameraBox {
  const w = Math.min(BOARD_W, Math.max(700, cam.w));
  const h = Math.min(BOARD_H, Math.max(592, cam.h));
  const x = Math.max(0, Math.min(BOARD_W - w, cam.x));
  const y = Math.max(0, Math.min(BOARD_H - h, cam.y));
  return { x, y, w, h };
}

function hexPolygonPoints(cx: number, cy: number, radius: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 6; i++) {
    const angle = (Math.PI / 180) * (60 * i - 30);
    pts.push(
      `${(cx + radius * Math.cos(angle)).toFixed(1)},${(cy + radius * Math.sin(angle)).toFixed(1)}`,
    );
  }
  return pts.join(' ');
}

function getTrTrackPos(n: number): { x: number; y: number } {
  const slot = (((n - 1) % 100) + 100) % 100 + 1;
  if (slot <= 25) {
    return { x: 34, y: 1466 - slot * 57.28 };
  }
  if (slot <= 50) {
    return { x: 34 + (slot - 25) * 68.2, y: 34 };
  }
  if (slot <= 75) {
    return { x: 1739, y: 34 + (slot - 50) * 57.28 };
  }
  return { x: 1739 - (slot - 75) * 68.2, y: 1466 };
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
  const rx = Math.max(2, size * 0.16);
  const palette = PLAYER_COLOR_HEX[color];
  return (
    <g key={key} style={{ pointerEvents: 'none' }}>
      {title && <title>{title}</title>}
      <rect
        x={x + 2}
        y={y + 3}
        width={size}
        height={size}
        rx={rx}
        fill="rgba(0,0,0,0.55)"
      />
      <rect
        x={x}
        y={y}
        width={size}
        height={size}
        rx={rx}
        fill={palette.glass}
        stroke={palette.edge}
        strokeWidth={2.2}
      />
      <path
        d={`M ${x + size - 2} ${y + 3} L ${x + size - 2} ${y + size - 2} L ${x + 3} ${y + size - 2}`}
        fill="none"
        stroke={palette.shadow}
        strokeWidth={2.5}
      />
      <polygon
        points={`${x + 2},${y + 2} ${x + size - 3},${y + 2} ${x + 2},${y + size * 0.62}`}
        fill="rgba(255,255,255,0.38)"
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
) {
  const half = size / 2;
  const x = cx - half;
  const y = cy - half;
  return (
    <g style={{ pointerEvents: 'none' }} data-testid={testId}>
      <title>{title}</title>
      <rect
        x={x + 2.5}
        y={y + 3.5}
        width={size}
        height={size}
        rx={7}
        fill="rgba(0,0,0,0.62)"
      />
      <rect
        x={x - 1}
        y={y - 1}
        width={size + 2}
        height={size + 2}
        rx={7.5}
        fill="none"
        stroke="rgba(15,23,42,0.72)"
        strokeWidth={2}
      />
      <rect
        x={x}
        y={y}
        width={size}
        height={size}
        rx={7}
        fill="rgba(255, 255, 255, 0.48)"
        stroke="#ffffff"
        strokeWidth={2.8}
      />
      <path
        d={`M ${x + size - 3} ${y + 4} L ${x + size - 3} ${y + size - 3} L ${x + 4} ${y + size - 3}`}
        fill="none"
        stroke="rgba(203, 213, 225, 0.75)"
        strokeWidth={2.4}
      />
      <polygon
        points={`${x + 3},${y + 3} ${x + size - 4},${y + 3} ${x + 3},${y + size * 0.62}`}
        fill="rgba(255, 255, 255, 0.52)"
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

  const dragRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    origCam: CameraBox;
  } | null>(null);
  const ignoreNextClickRef = useRef(false);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const queryState = viewToQueryState(view);
  const viewer = view.players.find((p) => p.id === view.viewerId);
  const plantCost = viewer ? getGreeneryPlantCost(queryState, viewer.id) : 8;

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

  // Oxygen 0..14 marker coordinate
  const o2Angle = ((-133.4 + view.globals.oxygen * (86.8 / 14)) * Math.PI) / 180;
  const o2X = MARS_CX + 569 * Math.cos(o2Angle);
  const o2Y = MARS_CY + 569 * Math.sin(o2Angle);

  // Thermometer -30..+8 coordinate
  const tempY =
    view.globals.temperature <= -30
      ? 1126
      : 1063 - ((view.globals.temperature + 28) / 2) * ((1063 - 260) / 18);

  const oceansRemaining = Math.max(0, 9 - view.globals.oceansPlaced);
  const milestonesClaimed = view.milestones.filter((m) => m.claimedBy !== null).length;
  const awardCost = getNextAwardCost(queryState);

  const canConvertPlants = Boolean(
    canAct &&
      !view.pendingPrompt &&
      view.phase === 'ACTION_PHASE' &&
      viewer &&
      viewer.stock.plants >= plantCost,
  );
  const canConvertHeat = Boolean(
    canAct &&
      !view.pendingPrompt &&
      view.phase === 'ACTION_PHASE' &&
      viewer &&
      viewer.stock.heat >= 8 &&
      view.globals.temperature < 8,
  );

  const zoomByFactor = (factor: number) => {
    setCamera((prev) => {
      const nextW = prev.w * factor;
      const nextH = prev.h * factor;
      const cx = prev.x + prev.w / 2;
      const cy = prev.y + prev.h / 2;
      return clampCamera({
        x: cx - nextW / 2,
        y: cy - nextH / 2,
        w: nextW,
        h: nextH,
      });
    });
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (camera.w >= BOARD_W - 2) return;
    dragRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      origCam: camera,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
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
    setCamera(
      clampCamera({
        ...drag.origCam,
        x: drag.origCam.x - dxScreen * scaleX,
        y: drag.origCam.y - dyScreen * scaleY,
      }),
    );
  };

  const handlePointerEnd = () => {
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

  const renderTileOverlay = (hex: HexState, cx: number, cy: number, radius: number) => {
    const clipId = `hex-clip-${hex.id}`;
    const boxW = Math.sqrt(3) * radius + 12;
    const boxH = radius * 2 + 12;
    const x = cx - boxW / 2;
    const y = cy - boxH / 2;
    const color = hex.tile ? getPlayerColor(hex.tile.ownerId) : 'neutral';

    return (
      <>
        <defs>
          <clipPath id={clipId}>
            <polygon points={hexPolygonPoints(cx, cy, radius - 1.5)} />
          </clipPath>
        </defs>

        {hex.tile?.kind === 'ocean' && (
          <g clipPath={`url(#${clipId})`} style={{ pointerEvents: 'none' }}>
            <polygon points={hexPolygonPoints(cx, cy, radius - 1.5)} fill="#0369a1" />
            {bgStage !== 'vector' && (
              <image
                href={tileHref(TABLETOP_ASSET_URLS.oceanTile, 240)}
                x={x}
                y={y}
                width={boxW}
                height={boxH}
                preserveAspectRatio="xMidYMid slice"
              />
            )}
          </g>
        )}

        {hex.tile?.kind === 'greenery' && (
          <g style={{ pointerEvents: 'none' }}>
            <g clipPath={`url(#${clipId})`}>
              <polygon points={hexPolygonPoints(cx, cy, radius - 1.5)} fill="#15803d" />
              {bgStage !== 'vector' && (
                <image
                  href={tileHref(TABLETOP_ASSET_URLS.greeneryTile, 200)}
                  x={x}
                  y={y}
                  width={boxW}
                  height={boxH}
                  preserveAspectRatio="xMidYMid slice"
                />
              )}
            </g>
            {renderPlayerCubeSvg(cx, cy, 28, color, `own-${hex.id}`)}
          </g>
        )}

        {hex.tile && isCityTileKind(hex.tile.kind) && (
          <g style={{ pointerEvents: 'none' }}>
            <g clipPath={`url(#${clipId})`}>
              <polygon
                points={hexPolygonPoints(cx, cy, radius - 1.5)}
                fill={hex.tile.kind === 'capital' ? '#ca8a04' : '#475569'}
              />
              {bgStage !== 'vector' && (
                <image
                  href={tileHref(TABLETOP_ASSET_URLS.cityTile, 220)}
                  x={x}
                  y={y}
                  width={boxW}
                  height={boxH}
                  preserveAspectRatio="xMidYMid slice"
                />
              )}
            </g>
            {hex.tile.kind === 'capital' && (
              <polygon
                points={hexPolygonPoints(cx, cy, radius - 3)}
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
                <polygon points={hexPolygonPoints(cx, cy, radius - 1.5)} fill="#92400e" />
                {bgStage !== 'vector' && (
                  <image
                    href={tileHref(TABLETOP_ASSET_URLS.specialTile, 220)}
                    x={x}
                    y={y}
                    width={boxW}
                    height={boxH}
                    preserveAspectRatio="xMidYMid slice"
                  />
                )}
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

      {/* Floating Top-Right Camera / Zoom Controls */}
      <div className="absolute right-2 top-2 z-20 flex items-center gap-1 rounded-lg border border-zinc-700/80 bg-zinc-950/85 p-1 shadow-xl backdrop-blur-md">
        <button
          type="button"
          onClick={() => setCamera(FULL_CAMERA)}
          className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[10px] font-bold transition ${
            camera.w >= BOARD_W - 2
              ? 'bg-amber-500 text-zinc-950'
              : 'text-zinc-300 hover:bg-zinc-800'
          }`}
          title="Fit full Tharsis board"
        >
          <Minimize2 className="h-3 w-3" />
          <span className="hidden sm:inline">Full</span>
        </button>
        <button
          type="button"
          onClick={() => setCamera(MARS_ZOOM_CAMERA)}
          className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[10px] font-bold transition ${
            camera.w < BOARD_W - 2 && Math.abs(camera.w - MARS_ZOOM_CAMERA.w) < 60
              ? 'bg-amber-500 text-zinc-950'
              : 'text-zinc-300 hover:bg-zinc-800'
          }`}
          title="Zoom into Mars hexes"
        >
          <Maximize2 className="h-3 w-3" />
          <span className="hidden sm:inline">Mars</span>
        </button>
        <button
          type="button"
          onClick={() => zoomByFactor(1 / 1.45)}
          className="rounded p-1 text-zinc-300 hover:bg-zinc-800 hover:text-white"
          title="Zoom in"
          aria-label="Zoom in"
        >
          <ZoomIn className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => zoomByFactor(1.45)}
          className="rounded p-1 text-zinc-300 hover:bg-zinc-800 hover:text-white"
          title="Zoom out"
          aria-label="Zoom out"
        >
          <ZoomOut className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Main Board SVG Container (Original 1773x1500 Coordinate System) */}
      <svg
        ref={svgRef}
        viewBox={`${camera.x} ${camera.y} ${camera.w} ${camera.h}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        className={`h-full w-full select-none ${camera.w < BOARD_W - 2 ? 'cursor-grab active:cursor-grabbing' : ''}`}
      >
        <defs>
          <radialGradient id="marsFallbackGrad" cx="42%" cy="38%" r="60%">
            <stop offset="0%" stopColor="#cf6747" />
            <stop offset="58%" stopColor="#9c3f27" />
            <stop offset="100%" stopColor="#3c1109" />
          </radialGradient>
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
                cx={291}
                cy={232}
                r={72}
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
              {phobos.tile && renderTileOverlay(phobos, 291, 232, 66)}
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
                points={hexPolygonPoints(256, 612, 66)}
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
              {ganymede.tile && renderTileOverlay(ganymede, 256, 612, 66)}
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
                renderTileOverlay(hex, cx, cy, HEX_R)
              ) : (
                <polygon
                  points={hexPolygonPoints(cx, cy, HEX_R - 1)}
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
        )}

        {/* 6. Vertical Thermometer White Cube (-30°C to +8°C) */}
        {renderWhiteGlobalCubeSvg(
          1582,
          tempY,
          44,
          'board-temp-marker',
          `Temperature: ${view.globals.temperature}°C`,
        )}

        {/* Quick Plant & Heat Conversion Buttons on Board when Eligible */}
        {canConvertPlants && viewer && (
          <g
            role="button"
            aria-label={`Convert ${plantCost} Plants to Greenery`}
            onClick={() => onCommand({ type: 'CONVERT_PLANTS', playerId: viewer.id })}
            className="cursor-pointer"
          >
            <rect
              x={1215}
              y={1185}
              width={165}
              height={44}
              rx={8}
              fill="rgba(6, 78, 59, 0.94)"
              stroke="#34d399"
              strokeWidth={3}
            />
            <text
              x={1297}
              y={1214}
              textAnchor="middle"
              fontSize="20"
              fontWeight="800"
              fill="#a7f3d0"
            >
              {plantCost} 🌿 → 🌳
            </text>
          </g>
        )}
        {canConvertHeat && viewer && (
          <g
            role="button"
            aria-label="Convert 8 Heat to raise Temperature"
            onClick={() => onCommand({ type: 'CONVERT_HEAT', playerId: viewer.id })}
            className="cursor-pointer"
          >
            <rect
              x={1395}
              y={1185}
              width={155}
              height={44}
              rx={8}
              fill="rgba(124, 45, 18, 0.94)"
              stroke="#fb923c"
              strokeWidth={3}
            />
            <text
              x={1472}
              y={1214}
              textAnchor="middle"
              fontSize="20"
              fontWeight="800"
              fill="#fed7aa"
            >
              8 🔥 → +2°C
            </text>
          </g>
        )}

        {/* 7. Printed Standard Projects (6 Rows) */}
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
                fill={legal ? 'rgba(245, 158, 11, 0.08)' : 'rgba(9, 9, 11, 0.25)'}
                stroke={legal ? '#fbbf24' : 'transparent'}
                strokeWidth={legal ? 3 : 0}
              />
              {effCost !== sp.cost && !isSellPatents && (
                <g style={{ pointerEvents: 'none' }}>
                  <rect
                    x={121}
                    y={y + 7}
                    width={44}
                    height={36}
                    rx={6}
                    fill="#065f46"
                    stroke="#34d399"
                    strokeWidth={2.5}
                  />
                  <text
                    x={143}
                    y={y + 32}
                    textAnchor="middle"
                    fontSize="22"
                    fontWeight="900"
                    fill="#a7f3d0"
                  >
                    {effCost}
                  </text>
                </g>
              )}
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
                  fill={claimable ? 'rgba(16, 185, 129, 0.2)' : 'transparent'}
                  stroke={claimable ? '#34d399' : 'transparent'}
                  strokeWidth={claimable ? 4 : 0}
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
                  fill={canFund ? 'rgba(56, 189, 248, 0.14)' : 'transparent'}
                  stroke={canFund ? '#38bdf8' : 'transparent'}
                  strokeWidth={canFund ? 3.5 : 0}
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
            fill="rgba(255, 255, 255, 0.48)"
            stroke="#facc15"
            strokeWidth={2.8}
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
