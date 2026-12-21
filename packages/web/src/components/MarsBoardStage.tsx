import React, { useEffect, useRef, useState } from 'react';
import { CARDS_BY_ID, STANDARD_PROJECTS_BY_ID, THARSIS_BOARD } from '@maaars/cards';
import {
  evaluateAwardValue,
  evaluateMilestoneValue,
  getEffectiveStandardProjectCost,
  getNeighbors,
  getNextAwardCost,
  getPaymentCapabilities,
  getValidSpaces,
  HexState,
  isCityTileKind,
  PlayerColor,
  PlayerCommand,
  PlayerView,
} from '@maaars/engine';
import { useBoardCamera } from '../hooks/useBoardCamera';
import { useTabletopUiStore } from '../store/useTabletopUiStore';
import {
  AWARD_FUND_ORDER_X,
  AWARD_FUND_ORDER_Y,
  AWARD_ICON_OFFSET_X,
  AWARD_ICON_Y,
  AWARD_SLOTS,
  AWARDS_CAMERA,
  AWARDS_PANEL_RECT,
  BOARD_H,
  BOARD_W,
  getHexCenter,
  getHexNeighborhoodCamera,
  getOxygenMarkerPos,
  getTemperatureMarkerY,
  getTrTrackPos,
  HEX_DX,
  HEX_DY,
  HEX_RX,
  HEX_RY,
  hexPolygonPoints,
  MARS_CX,
  MARS_CY,
  MILESTONE_CLAIM_ORDER_X,
  MILESTONE_CLAIM_ORDER_Y,
  MILESTONE_ICON_OFFSET_X,
  MILESTONE_ICON_Y,
  MILESTONE_SLOTS,
  MILESTONES_CAMERA,
  MILESTONES_PANEL_RECT,
  ROW_COUNTS,
  STANDARD_PROJECT_SLOTS,
  STANDARD_PROJECTS_CAMERA,
  STANDARD_PROJECTS_PANEL_RECT,
  TILE_INTRINSICS,
} from '../utils/boardGeometry';
import {
  buildWsrvAssetUrl,
  buildWsrvCropUrl,
  CARD_CROPPED_TILE_SPECS,
  TABLETOP_ASSET_URLS,
} from '../utils/tabletopAssets';
import { computeBoardScoringHighlights } from '../utils/finalScoringHelpers';
import { viewToQueryState } from '../utils/viewHelpers';
import {
  BOARD_PLAYER_CUBE_SIZE,
  PlayerCubeGradientDefs,
  renderPlayerCubeSvg,
  renderWhiteGlobalCubeSvg,
} from './BoardCubes';
import { ConfirmDialogModal } from './ConfirmDialogModal';
import { renderCapitalTileSvg, renderSpecialTileSvg } from './SpecialBoardTiles';

export const MarsBoardStage: React.FC<{
  view: PlayerView;
  inspectedPlayerId?: string;
  canAct: boolean;
  devPaintTile?: ((spaceId: string) => void) | null;
  onCommand: (cmd: PlayerCommand) => void;
}> = ({ view, inspectedPlayerId, canAct, devPaintTile = null, onCommand }) => {
  const [hoveredHex, setHoveredHex] = useState<HexState | null>(null);
  const [bgStage, setBgStage] = useState<'wsrv' | 'direct' | 'vector'>('wsrv');
  const [newTileIds, setNewTileIds] = useState<Set<string>>(() => new Set());
  const prevBoardRef = useRef<{
    gameId: string;
    lastLogId: number;
    tileKeys: Map<string, string>;
  } | null>(null);

  const lastLogId = view.log.length > 0 ? view.log[view.log.length - 1].id : 0;
  const tileSignature = view.spaces
    .map((s) => (s.tile ? `${s.id}:${s.tile.kind}:${s.tile.ownerId}` : ''))
    .filter(Boolean)
    .join(',');

  useEffect(() => {
    const prev = prevBoardRef.current;
    const currentMap = new Map<string, string>();
    for (const s of view.spaces) {
      if (s.tile) currentMap.set(s.id, `${s.tile.kind}:${s.tile.ownerId}`);
    }
    prevBoardRef.current = { gameId: view.id, lastLogId, tileKeys: currentMap };

    if (!prev || prev.gameId !== view.id || lastLogId <= prev.lastLogId) {
      return;
    }

    const added = new Set<string>();
    for (const [id] of currentMap) {
      if (!prev.tileKeys.has(id)) added.add(id);
    }
    if (added.size === 0) return;

    setNewTileIds(added);
    const timer = window.setTimeout(() => {
      setNewTileIds(new Set());
    }, 650);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view.id, lastLogId, tileSignature]);

  const confirmDialog = useTabletopUiStore((s) => s.confirmDialog);
  const setConfirmDialog = useTabletopUiStore((s) => s.setConfirmDialog);
  const setPaymentTarget = useTabletopUiStore((s) => s.setPaymentTarget);

  const {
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
  } = useBoardCamera();

  const queryState = viewToQueryState(view);
  const viewer = view.players.find((p) => p.id === view.viewerId);
  const activeInspectedId =
    inspectedPlayerId && view.players.some((p) => p.id === inspectedPlayerId)
      ? inspectedPlayerId
      : (view.viewerId ?? view.players[0]?.id ?? '');
  const inspectedPlayer =
    view.players.find((p) => p.id === activeInspectedId) ?? viewer ?? view.players[0];
  const isGameOver = view.phase === 'GAME_OVER';
  const boardScoring = isGameOver
    ? computeBoardScoringHighlights(view, activeInspectedId)
    : null;
  const tileOpacityForHex = (hexId: string): number => {
    if (!boardScoring) return 1;
    if (boardScoring.hexHighlights[hexId]) return 1;
    if (boardScoring.supportingHexIds.has(hexId)) return 0.86;
    return 0.28;
  };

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

  const o2Pos = getOxygenMarkerPos(view.globals.oxygen);
  const tempY = getTemperatureMarkerY(view.globals.temperature);
  const oceansRemaining = Math.max(0, 9 - view.globals.oceansPlaced);
  const milestonesClaimed = view.milestones.filter((m) => m.claimedBy !== null).length;
  const awardCost = getNextAwardCost(queryState);

  const handleHexActivate = (hex: HexState) => {
    if (ignoreNextClickRef.current) {
      ignoreNextClickRef.current = false;
      return;
    }
    if (devPaintTile) {
      devPaintTile(hex.id);
      return;
    }
    const isTarget = validSet.has(hex.id);
    if (selectSpacePrompt && viewer) {
      if (!isZoomed) {
        const { cx, cy } = getHexCenter(hex);
        zoomToCamera(getHexNeighborhoodCamera(cx, cy));
        return;
      }
      if (isTarget) {
        resetCamera();
        onCommand({
          type: 'RESPOND_PROMPT',
          playerId: viewer.id,
          promptId: selectSpacePrompt.id,
          spaceId: hex.id,
        });
        return;
      }
    }
    setHoveredHex((prev) => (prev?.id === hex.id ? null : hex));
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

  const renderCardCroppedTileImage = (
    kind: string,
    cx: number,
    cy: number,
    rx: number,
    ry: number,
  ) => {
    const spec = CARD_CROPPED_TILE_SPECS[kind];
    const card = spec ? CARDS_BY_ID[spec.cardId] : undefined;
    if (!spec || !card || bgStage === 'vector') {
      return null;
    }
    // Slight overscan excludes white card paper while preserving the printed tile bevel inside the clip.
    const overscan = 1.015;
    const targetW = Math.sqrt(3) * rx * overscan;
    const targetH = 2 * ry * overscan;

    if (bgStage === 'wsrv') {
      return (
        <image
          data-tile-art={kind}
          href={buildWsrvCropUrl(card.image.fullUrl, spec.cx, spec.cy, spec.cw, spec.ch, 90)}
          x={cx - targetW / 2}
          y={cy - targetH / 2}
          width={targetW}
          height={targetH}
          preserveAspectRatio="none"
        />
      );
    }

    const imgW = targetW * (spec.srcW / spec.cw);
    const imgH = targetH * (spec.srcH / spec.ch);
    const imgX = cx - ((spec.cx + spec.cw / 2) / spec.srcW) * imgW;
    const imgY = cy - ((spec.cy + spec.ch / 2) / spec.srcH) * imgH;
    return (
      <image
        data-tile-art={kind}
        href={encodeURI(card.image.fullUrl)}
        x={imgX}
        y={imgY}
        width={imgW}
        height={imgH}
        preserveAspectRatio="none"
      />
    );
  };

  const renderCustomTileEdgeSvg = (
    kind: string,
    cx: number,
    cy: number,
    rx: number,
    ry: number,
  ) => {
    const rbx = rx - 4.4;
    const rby = ry - 4.4;
    const verts = Array.from({ length: 6 }, (_, i) => {
      const angle = (Math.PI / 180) * (60 * i - 30);
      return `${(cx + rbx * Math.cos(angle)).toFixed(1)},${(cy + rby * Math.sin(angle)).toFixed(1)}`;
    });
    const isCapital = kind === 'capital';
    return (
      <g data-tile-edge={kind} style={{ pointerEvents: 'none' }}>
        <polygon
          points={hexPolygonPoints(cx, cy, rx - 1.6, ry - 1.6)}
          fill="none"
          stroke={isCapital ? '#3a2414' : '#3a1c08'}
          strokeWidth={5.0}
          strokeLinejoin="round"
        />
        <polyline
          points={`${verts[3]} ${verts[4]} ${verts[5]} ${verts[0]}`}
          fill="none"
          stroke={isCapital ? '#ffffff' : '#e8b26a'}
          strokeOpacity={isCapital ? 0.65 : 0.5}
          strokeWidth={2.0}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <polyline
          points={`${verts[0]} ${verts[1]} ${verts[2]} ${verts[3]}`}
          fill="none"
          stroke={isCapital ? '#2b190d' : '#240f04'}
          strokeOpacity={isCapital ? 0.68 : 0.82}
          strokeWidth={2.4}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <polygon
          points={hexPolygonPoints(cx, cy, rx - 0.8, ry - 0.8)}
          fill="none"
          stroke="#1e0d04"
          strokeWidth={2.2}
          strokeLinejoin="round"
        />
      </g>
    );
  };

  const renderTileOverlay = (
    hex: HexState,
    cx: number,
    cy: number,
    rx: number,
    ry = rx,
    idPrefix = '',
  ) => {
    const clipId = `${idPrefix}hex-clip-${hex.id}`;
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
            {renderPlayerCubeSvg(
              cx,
              cy,
              BOARD_PLAYER_CUBE_SIZE,
              color,
              `${idPrefix}own-${hex.id}`,
              undefined,
              undefined,
              idPrefix,
            )}
          </g>
        )}

        {hex.tile && isCityTileKind(hex.tile.kind) && (
          <g style={{ pointerEvents: 'none' }} data-tile-kind={hex.tile.kind}>
            <g clipPath={`url(#${clipId})`}>
              {hex.tile.kind === 'capital' ? (
                <>
                  {renderCapitalTileSvg({
                    cx,
                    cy,
                    rx,
                    ry,
                    points: hexPolygonPoints(cx, cy, rx - 0.8, ry - 0.8),
                  })}
                  {bgStage !== 'vector' && renderCardCroppedTileImage('capital', cx, cy, rx, ry)}
                </>
              ) : (
                <>
                  <polygon
                    points={hexPolygonPoints(cx, cy, rx - 0.8, ry - 0.8)}
                    fill="#475569"
                  />
                  {bgStage !== 'vector' && renderTileImage('city', cx, cy, rx, ry)}
                </>
              )}
            </g>
            {hex.tile.kind === 'capital' && renderCustomTileEdgeSvg('capital', cx, cy, rx, ry)}
            {renderPlayerCubeSvg(
              cx,
              cy,
              BOARD_PLAYER_CUBE_SIZE,
              color,
              `${idPrefix}own-${hex.id}`,
              undefined,
              undefined,
              idPrefix,
            )}
          </g>
        )}

        {hex.tile &&
          hex.tile.kind !== 'ocean' &&
          hex.tile.kind !== 'greenery' &&
          !isCityTileKind(hex.tile.kind) && (
            <g style={{ pointerEvents: 'none' }} data-tile-kind={hex.tile.kind}>
              <g clipPath={`url(#${clipId})`}>
                {renderSpecialTileSvg(hex.tile.kind, {
                  cx,
                  cy,
                  rx,
                  ry,
                  points: hexPolygonPoints(cx, cy, rx - 0.8, ry - 0.8),
                })}
                {bgStage !== 'vector' && renderCardCroppedTileImage(hex.tile.kind, cx, cy, rx, ry)}
              </g>
              {renderCustomTileEdgeSvg(hex.tile.kind, cx, cy, rx, ry)}
              {renderPlayerCubeSvg(
                cx,
                cy,
                BOARD_PLAYER_CUBE_SIZE,
                color,
                `${idPrefix}own-${hex.id}`,
                undefined,
                undefined,
                idPrefix,
              )}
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

  const renderBoardScene = (idPrefix: string, interactive: boolean) => (
    <>
      <defs>
        <radialGradient id={`${idPrefix}marsFallbackGrad`} cx="42%" cy="38%" r="60%">
          <stop offset="0%" stopColor="#cf6747" />
          <stop offset="58%" stopColor="#9c3f27" />
          <stop offset="100%" stopColor="#3c1109" />
        </radialGradient>
        <PlayerCubeGradientDefs idPrefix={idPrefix} />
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
            fill={`url(#${idPrefix}marsFallbackGrad)`}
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
            onClick={interactive ? () => handleHexActivate(phobos) : undefined}
            onMouseEnter={interactive ? () => setHoveredHex(phobos) : undefined}
            onMouseLeave={interactive ? () => setHoveredHex(null) : undefined}
            className={interactive ? 'cursor-pointer' : undefined}
            style={interactive ? undefined : { pointerEvents: 'none' }}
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
            {phobos.tile && (
              <g opacity={tileOpacityForHex(phobos.id)}>
                {renderTileOverlay(phobos, 289.5, 236, 66, 66, idPrefix)}
              </g>
            )}
            {interactive && newTileIds.has(phobos.id) && (
              <circle
                data-newly-placed="true"
                cx={289.5}
                cy={236}
                r={68}
                fill="none"
                stroke="#fde047"
                className="tm-hex-ripple pointer-events-none"
              />
            )}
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
            onClick={interactive ? () => handleHexActivate(ganymede) : undefined}
            onMouseEnter={interactive ? () => setHoveredHex(ganymede) : undefined}
            onMouseLeave={interactive ? () => setHoveredHex(null) : undefined}
            className={interactive ? 'cursor-pointer' : undefined}
            style={interactive ? undefined : { pointerEvents: 'none' }}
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
            {ganymede.tile && (
              <g opacity={tileOpacityForHex(ganymede.id)}>
                {renderTileOverlay(ganymede, 257, 619, 68, 68, idPrefix)}
              </g>
            )}
            {interactive && newTileIds.has(ganymede.id) && (
              <polygon
                data-newly-placed="true"
                points={hexPolygonPoints(257, 619, 68, 68)}
                fill="none"
                stroke="#fde047"
                className="tm-hex-ripple pointer-events-none"
              />
            )}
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
            data-hex-id={interactive ? hex.id : undefined}
            onMouseEnter={interactive ? () => setHoveredHex(hex) : undefined}
            onMouseLeave={interactive ? () => setHoveredHex(null) : undefined}
            onClick={interactive ? () => handleHexActivate(hex) : undefined}
            className={interactive ? 'cursor-pointer' : undefined}
            style={interactive ? undefined : { pointerEvents: 'none' }}
          >
            {hex.tile ? (
              <g opacity={tileOpacityForHex(hex.id)}>
                {renderTileOverlay(hex, cx, cy, HEX_RX, HEX_RY, idPrefix)}
              </g>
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

            {interactive && newTileIds.has(hex.id) && (
              <polygon
                data-newly-placed="true"
                points={hexPolygonPoints(cx, cy, HEX_RX - 0.5, HEX_RY - 0.5)}
                fill="none"
                stroke="#fde047"
                strokeLinejoin="round"
                className="tm-hex-ripple pointer-events-none"
              />
            )}

            {/* Land Claim Marker Cube */}
            {!hex.tile &&
              hex.claimedBy &&
              renderPlayerCubeSvg(
                cx,
                cy,
                BOARD_PLAYER_CUBE_SIZE,
                getPlayerColor(hex.claimedBy),
                `${idPrefix}claim-${hex.id}`,
                'Land Claim',
                undefined,
                idPrefix,
              )}
          </g>
        );
      })}

      {/* 4. Ocean Supply Reserve Count (0 - 9 remaining) */}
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

      {/* 5. Curved Oxygen White Cube (0% - 14%) */}
      {renderWhiteGlobalCubeSvg(
        o2Pos.x,
        o2Pos.y,
        44,
        interactive ? 'board-oxygen-marker' : 'loupe-oxygen-marker',
        `Oxygen: ${view.globals.oxygen}%`,
        o2Pos.rotationDeg,
      )}

      {/* 6. Vertical Thermometer White Cube (-30°C to +8°C) */}
      {renderWhiteGlobalCubeSvg(
        1578,
        tempY,
        44,
        interactive ? 'board-temp-marker' : 'loupe-temp-marker',
        `Temperature: ${view.globals.temperature}°C`,
      )}

      {/* 7. Printed Standard Projects (1st tap zooms panel, 2nd tap opens Player Mat payment or confirm) */}
      {interactive &&
        !selectSpacePrompt &&
        (!isZoomed ? (
          <g
            key="sp-zoom-hitbox"
            role="button"
            aria-label="Zoom to Standard Projects"
            onClick={() => {
              if (ignoreNextClickRef.current) {
                ignoreNextClickRef.current = false;
                return;
              }
              zoomToCamera(STANDARD_PROJECTS_CAMERA);
            }}
            className="cursor-pointer"
          >
            <rect
              data-testid="standard-projects-zoom-hitbox"
              x={STANDARD_PROJECTS_PANEL_RECT.x}
              y={STANDARD_PROJECTS_PANEL_RECT.y}
              width={STANDARD_PROJECTS_PANEL_RECT.w}
              height={STANDARD_PROJECTS_PANEL_RECT.h}
              rx={10}
              fill="transparent"
              stroke="transparent"
              strokeWidth={0}
            />
          </g>
        ) : (
          STANDARD_PROJECT_SLOTS.map(({ id, y }) => {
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
                !(sp.id === 'asteroid' && view.globals.temperature >= 8) &&
                !(
                  sp.id === 'city' &&
                  getValidSpaces(queryState, viewer!.id, 'city', 'standard_city').length === 0
                ) &&
                !(
                  sp.id === 'greenery' &&
                  getValidSpaces(queryState, viewer!.id, 'greenery', 'greenery').length === 0
                ),
            );

            return (
              <g
                key={sp.id}
                role="button"
                aria-label={`Standard Project: ${sp.name}`}
                onClick={() => {
                  if (!legal || !viewer || ignoreNextClickRef.current) return;
                  if (isSellPatents) {
                    setConfirmDialog({ kind: 'sellPatents', playerId: viewer.id });
                  } else {
                    resetCamera();
                    setPaymentTarget(
                      { kind: 'standardProject', projectId: sp.id },
                      {
                        returnTo: {
                          kind: 'boardZoom',
                          camera: STANDARD_PROJECTS_CAMERA,
                        },
                      },
                    );
                  }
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
          })
        ))}

      {/* 8. Printed Milestones (5 Slots: 1st tap zooms panel, 2nd tap opens Player Mat payment) */}
      {!view.options.soloMode && (
        <>
          {MILESTONE_SLOTS.map(({ id, x }) => {
            const def = THARSIS_BOARD.milestones.find((m) => m.id === id);
            const stateEntry = view.milestones.find((ms) => ms.id === id);
            if (!def || !stateEntry || !stateEntry.claimedBy) return null;
            const claimedOrderIdx = view.milestones
              .filter((ms) => ms.claimedBy !== null)
              .findIndex((ms) => ms.id === def.id);

            return (
              <g key={`ms-cubes-${def.id}`} style={{ pointerEvents: 'none' }}>
                {renderPlayerCubeSvg(
                  x + MILESTONE_ICON_OFFSET_X,
                  MILESTONE_ICON_Y,
                  BOARD_PLAYER_CUBE_SIZE,
                  getPlayerColor(stateEntry.claimedBy),
                  `${idPrefix}ms-icon-${def.id}`,
                  `${def.name} claimed`,
                  interactive ? `ms-icon-${def.id}` : undefined,
                  idPrefix,
                )}
                {claimedOrderIdx >= 0 &&
                  claimedOrderIdx < MILESTONE_CLAIM_ORDER_X.length &&
                  renderPlayerCubeSvg(
                    MILESTONE_CLAIM_ORDER_X[claimedOrderIdx],
                    MILESTONE_CLAIM_ORDER_Y,
                    BOARD_PLAYER_CUBE_SIZE,
                    getPlayerColor(stateEntry.claimedBy),
                    `${idPrefix}ms-price-${def.id}`,
                    `${def.name} claim cost (8 M€)`,
                    interactive ? `ms-price-${def.id}` : undefined,
                    idPrefix,
                  )}
              </g>
            );
          })}

          {interactive &&
            !selectSpacePrompt &&
            (!isZoomed ? (
              <g
                key="milestones-zoom-hitbox"
                role="button"
                aria-label="Zoom to Milestones"
                onClick={() => {
                  if (ignoreNextClickRef.current) {
                    ignoreNextClickRef.current = false;
                    return;
                  }
                  zoomToCamera(MILESTONES_CAMERA);
                }}
                className="cursor-pointer"
              >
                <rect
                  data-testid="milestones-zoom-hitbox"
                  x={MILESTONES_PANEL_RECT.x}
                  y={MILESTONES_PANEL_RECT.y}
                  width={MILESTONES_PANEL_RECT.w}
                  height={MILESTONES_PANEL_RECT.h}
                  rx={10}
                  fill="transparent"
                  stroke="transparent"
                  strokeWidth={0}
                />
              </g>
            ) : (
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

                return (
                  <g
                    key={def.id}
                    role="button"
                    aria-label={`Milestone: ${def.name}`}
                    onClick={() => {
                      if (!claimable || !viewer || ignoreNextClickRef.current) return;
                      resetCamera();
                      setPaymentTarget(
                        { kind: 'milestone', milestoneId: def.id },
                        {
                          returnTo: {
                            kind: 'boardZoom',
                            camera: MILESTONES_CAMERA,
                          },
                        },
                      );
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
                  </g>
                );
              })
            ))}
        </>
      )}

      {/* 9. Printed Awards (5 Slots: 1st tap zooms panel, 2nd tap opens Player Mat payment) */}
      {!view.options.soloMode && (
        <>
          {AWARD_SLOTS.map(({ id, x }) => {
            const def = THARSIS_BOARD.awards.find((a) => a.id === id);
            const entry = view.awards.find((aw) => aw.id === id);
            if (!def || !entry || !entry.fundedBy) return null;
            const fundedOrderIdx = view.awards
              .filter((aw) => aw.fundedBy !== null)
              .findIndex((aw) => aw.id === def.id);

            return (
              <g key={`aw-cubes-${def.id}`} style={{ pointerEvents: 'none' }}>
                {renderPlayerCubeSvg(
                  x + AWARD_ICON_OFFSET_X,
                  AWARD_ICON_Y,
                  BOARD_PLAYER_CUBE_SIZE,
                  getPlayerColor(entry.fundedBy),
                  `${idPrefix}aw-icon-${def.id}`,
                  `${def.name} funded`,
                  interactive ? `aw-icon-${def.id}` : undefined,
                  idPrefix,
                )}
                {fundedOrderIdx >= 0 &&
                  fundedOrderIdx < AWARD_FUND_ORDER_X.length &&
                  renderPlayerCubeSvg(
                    AWARD_FUND_ORDER_X[fundedOrderIdx],
                    AWARD_FUND_ORDER_Y,
                    BOARD_PLAYER_CUBE_SIZE,
                    getPlayerColor(entry.fundedBy),
                    `${idPrefix}aw-price-${def.id}`,
                    `${def.name} funding slot`,
                    interactive ? `aw-price-${def.id}` : undefined,
                    idPrefix,
                  )}
              </g>
            );
          })}

          {interactive &&
            !selectSpacePrompt &&
            (!isZoomed ? (
              <g
                key="awards-zoom-hitbox"
                role="button"
                aria-label="Zoom to Awards"
                onClick={() => {
                  if (ignoreNextClickRef.current) {
                    ignoreNextClickRef.current = false;
                    return;
                  }
                  zoomToCamera(AWARDS_CAMERA);
                }}
                className="cursor-pointer"
              >
                <rect
                  data-testid="awards-zoom-hitbox"
                  x={AWARDS_PANEL_RECT.x}
                  y={AWARDS_PANEL_RECT.y}
                  width={AWARDS_PANEL_RECT.w}
                  height={AWARDS_PANEL_RECT.h}
                  rx={10}
                  fill="transparent"
                  stroke="transparent"
                  strokeWidth={0}
                />
              </g>
            ) : (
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
                    getPaymentCapabilities(queryState, viewer.id, { cost: awardCost })
                      .maxSpendable >= awardCost,
                );

                return (
                  <g
                    key={def.id}
                    role="button"
                    aria-label={`Award: ${def.name}`}
                    onClick={() => {
                      if (!canFund || !viewer || awardCost === null || ignoreNextClickRef.current) {
                        return;
                      }
                      resetCamera();
                      setPaymentTarget(
                        { kind: 'award', awardId: def.id },
                        {
                          returnTo: {
                            kind: 'boardZoom',
                            camera: AWARDS_CAMERA,
                          },
                        },
                      );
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
                  </g>
                );
              })
            ))}
        </>
      )}

      {/* 10. Perimeter TR Marker Cubes & Plain White Generation Cube */}
      <g
        role={interactive && (canPassGen || canEndTurn) ? 'button' : undefined}
        aria-label={
          interactive
            ? canPassGen
              ? 'Pass Generation'
              : canEndTurn
                ? 'End Turn'
                : `Generation ${view.generation}`
            : undefined
        }
        onClick={
          interactive
            ? () => {
                if (ignoreNextClickRef.current || !viewer) return;
                if (canPassGen) {
                  setConfirmDialog({ kind: 'genAction', action: 'pass', playerId: viewer.id });
                } else if (canEndTurn) {
                  setConfirmDialog({ kind: 'genAction', action: 'end', playerId: viewer.id });
                }
              }
            : undefined
        }
        className={interactive && (canPassGen || canEndTurn) ? 'cursor-pointer' : 'cursor-default'}
        style={interactive ? undefined : { pointerEvents: 'none' }}
      >
        {interactive && (
          <rect x={genPos.x - 32} y={genPos.y - 32} width={64} height={64} fill="transparent" />
        )}
        {renderWhiteGlobalCubeSvg(
          genPos.x,
          genPos.y,
          44,
          interactive ? 'board-gen-marker' : 'loupe-gen-marker',
          `Generation ${view.generation}`,
        )}
      </g>

      {Array.from(playersByTr.entries()).map(([slot, group]) => {
        const base = getTrTrackPos(slot);
        const offsets: Array<[number, number]> =
          group.length === 1
            ? [[0, 0]]
            : [
                [-9, -9],
                [9, -9],
                [-9, 9],
                [9, 9],
              ];
        return group.map((p, idx) => {
          const [ox, oy] = offsets[idx % offsets.length];
          const isGenCollision = (((view.generation - 1) % 100) + 100) % 100 + 1 === slot;
          const shiftY = isGenCollision ? 12 : 0;
          return renderPlayerCubeSvg(
            base.x + ox,
            base.y + oy + shiftY,
            group.length > 1 ? 30 : BOARD_PLAYER_CUBE_SIZE,
            p.color,
            `${idPrefix}tr-cube-${p.id}`,
            `${p.name}: TR ${p.tr}`,
            interactive ? `tr-cube-${p.id}` : undefined,
            idPrefix,
          );
        });
      })}

      {/* 11. Diegetic Final Scoring Highlights Layer (GAME_OVER) */}
      {interactive && boardScoring && inspectedPlayer && (
        <g data-testid="board-final-scoring-layer" style={{ pointerEvents: 'none' }}>
          {/* Dashed golden links from owned cities to adjacent scoring greeneries */}
          {boardScoring.cityLinks.map((link, idx) => {
            const fromHex = view.spaces.find((s) => s.id === link.fromId);
            const toHex = view.spaces.find((s) => s.id === link.toId);
            if (!fromHex || !toHex) return null;
            const p1 = getHexCenter(fromHex);
            const p2 = getHexCenter(toHex);
            return (
              <line
                key={`link-${link.fromId}-${link.toId}-${idx}`}
                data-testid="score-city-greenery-link"
                x1={p1.cx}
                y1={p1.cy}
                x2={p2.cx}
                y2={p2.cy}
                stroke="#fde047"
                strokeWidth={4.5}
                strokeDasharray="8 6"
                strokeLinecap="round"
                opacity={0.92}
              />
            );
          })}

          {/* Glowing outlines & floating VP medallions on owned tiles */}
          {Object.entries(boardScoring.hexHighlights).map(([hexId, info]) => {
            const hex = view.spaces.find((s) => s.id === hexId);
            if (!hex) return null;
            const { cx, cy } = getHexCenter(hex);
            const strokeColor = info.role === 'ownedGreenery' ? '#34d399' : '#fde047';
            const badgeText =
              info.role === 'ownedGreenery'
                ? `+${info.boardVp}`
                : info.role === 'ownedCity'
                  ? info.cardVp > 0
                    ? `+${info.boardVp} ★+${info.cardVp}`
                    : `+${info.boardVp}`
                  : info.cardVp !== 0
                    ? `★${info.cardVp > 0 ? `+${info.cardVp}` : info.cardVp}`
                    : null;
            const badgeW = badgeText ? Math.max(40, badgeText.length * 14 + 14) : 0;

            return (
              <g key={`score-hex-${hexId}`}>
                {hexId === 'c02' ? (
                  <circle
                    cx={cx}
                    cy={cy}
                    r={68}
                    fill="none"
                    stroke={strokeColor}
                    strokeWidth={6}
                  />
                ) : (
                  <polygon
                    points={hexPolygonPoints(
                      cx,
                      cy,
                      hexId === 'c01' ? 68 : HEX_RX - 1,
                      hexId === 'c01' ? 68 : HEX_RY - 1,
                    )}
                    fill="none"
                    stroke={strokeColor}
                    strokeWidth={6}
                    strokeLinejoin="round"
                  />
                )}
                {badgeText && (
                  <g data-testid={`score-hex-vp-${hexId}`}>
                    <rect
                      x={cx + 24 - badgeW / 2}
                      y={cy - 44}
                      width={badgeW}
                      height={32}
                      rx={10}
                      fill="#09090b"
                      fillOpacity={0.95}
                      stroke={strokeColor}
                      strokeWidth={3}
                    />
                    <text
                      x={cx + 24}
                      y={cy - 21}
                      textAnchor="middle"
                      fontSize="21"
                      fontWeight="900"
                      fill={strokeColor}
                    >
                      {badgeText}
                    </text>
                  </g>
                )}
              </g>
            );
          })}

          {/* Milestones panel highlights & dimming (non-solo) */}
          {!view.options.soloMode &&
            MILESTONE_SLOTS.map(({ id, x }) => {
              const won = boardScoring.wonMilestones.find((m) => m.id === id);
              if (!won) {
                return (
                  <rect
                    key={`score-ms-dim-${id}`}
                    x={x}
                    y={1340}
                    width={143}
                    height={84}
                    rx={6}
                    fill="rgba(4,3,8,0.5)"
                  />
                );
              }
              return (
                <g
                  key={`score-ms-won-${id}`}
                  data-testid={`score-highlight-milestone-${id}`}
                >
                  <rect
                    x={x - 3}
                    y={1336}
                    width={149}
                    height={92}
                    rx={9}
                    fill="none"
                    stroke="#fde047"
                    strokeWidth={6}
                  />
                  <rect
                    x={x + 86}
                    y={1322}
                    width={58}
                    height={32}
                    rx={9}
                    fill="#f59e0b"
                    stroke="#fef08a"
                    strokeWidth={2.5}
                  />
                  <text
                    x={x + 115}
                    y={1346}
                    textAnchor="middle"
                    fontSize="22"
                    fontWeight="900"
                    fill="#09090b"
                  >
                    +5
                  </text>
                </g>
              );
            })}

          {/* Awards panel highlights & dimming (non-solo) */}
          {!view.options.soloMode &&
            AWARD_SLOTS.map(({ id, x }) => {
              const won = boardScoring.wonAwards.find((a) => a.id === id);
              if (!won) {
                return (
                  <rect
                    key={`score-aw-dim-${id}`}
                    x={x}
                    y={1340}
                    width={146}
                    height={84}
                    rx={6}
                    fill="rgba(4,3,8,0.5)"
                  />
                );
              }
              const isFirst = won.place === 1;
              const strokeColor = isFirst ? '#fde047' : '#e2e8f0';
              const badgeBg = isFirst ? '#f59e0b' : '#cbd5e1';
              const label = isFirst ? '1st · +5' : '2nd · +2';
              return (
                <g key={`score-aw-won-${id}`} data-testid={`score-highlight-award-${id}`}>
                  <rect
                    x={x - 3}
                    y={1336}
                    width={152}
                    height={92}
                    rx={9}
                    fill="none"
                    stroke={strokeColor}
                    strokeWidth={6}
                  />
                  <rect
                    x={x + 56}
                    y={1322}
                    width={96}
                    height={32}
                    rx={9}
                    fill={badgeBg}
                    stroke={strokeColor}
                    strokeWidth={2.5}
                  />
                  <text
                    x={x + 104}
                    y={1346}
                    textAnchor="middle"
                    fontSize="19"
                    fontWeight="900"
                    fill="#09090b"
                  >
                    {label}
                  </text>
                </g>
              );
            })}

          {/* Perimeter TR marker glowing halo + clamped callout badge */}
          {(() => {
            const slot = (((inspectedPlayer.tr - 1) % 100) + 100) % 100 + 1;
            const trPos = getTrTrackPos(slot);
            const badgeX = Math.max(95, Math.min(BOARD_W - 95, trPos.x));
            const badgeY = Math.max(55, Math.min(BOARD_H - 55, trPos.y));
            const label = `TR +${inspectedPlayer.tr}`;
            const pillW = Math.max(108, label.length * 14 + 26);
            return (
              <g data-testid="score-highlight-tr">
                <circle
                  cx={trPos.x}
                  cy={trPos.y}
                  r={30}
                  fill="none"
                  stroke="#fde047"
                  strokeWidth={6}
                />
                <rect
                  x={badgeX - pillW / 2}
                  y={badgeY - 22}
                  width={pillW}
                  height={40}
                  rx={12}
                  fill="#09090b"
                  fillOpacity={0.95}
                  stroke="#fde047"
                  strokeWidth={3.5}
                />
                <text
                  x={badgeX}
                  y={badgeY + 6}
                  textAnchor="middle"
                  fontSize="24"
                  fontWeight="900"
                  fill="#fde047"
                >
                  {label}
                </text>
              </g>
            );
          })()}
        </g>
      )}
    </>
  );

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
        data-board-svg="true"
        viewBox={`${camera.x} ${camera.y} ${camera.w} ${camera.h}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        onPointerLeave={handlePointerEnd}
        style={{ touchAction: 'none' }}
        className={`h-full w-full select-none ${isZoomed ? 'cursor-grab active:cursor-grabbing' : ''}`}
      >
        {renderBoardScene('main-', true)}
      </svg>

      {/* Bottom 0.5s Hold Zoomed Map Loupe Window */}
      {loupePoint && (
        <div
          data-testid="board-loupe-window"
          aria-hidden="true"
          className="pointer-events-none fixed inset-x-2 bottom-2 z-40 mx-auto max-w-md pb-safe"
        >
          <div className="relative h-[210px] w-full overflow-hidden rounded-2xl border-2 border-amber-400/75 bg-[#040308] shadow-[0_12px_40px_rgba(0,0,0,0.9)] sm:h-[245px]">
            <svg
              data-testid="board-loupe-svg"
              viewBox={`${(loupePoint.x - 240).toFixed(1)} ${(loupePoint.y - 130).toFixed(1)} 480 260`}
              preserveAspectRatio="xMidYMid slice"
              className="h-full w-full select-none"
            >
              {renderBoardScene('loupe-', false)}
            </svg>
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <span className="h-5 w-5 rounded-full border border-amber-300/75 shadow-[0_0_0_1px_rgba(0,0,0,0.6)]" />
            </div>
          </div>
        </div>
      )}

      {confirmDialog?.kind === 'genAction' &&
        viewer &&
        confirmDialog.playerId === viewer.id && (
          <ConfirmDialogModal
            testId="gen-pass-confirm-modal"
            title={confirmDialog.action === 'pass' ? 'Pass Generation?' : 'End Turn?'}
            message={
              confirmDialog.action === 'pass'
                ? 'Are you sure you want to pass for the rest of this generation?'
                : 'Are you sure you want to end your turn?'
            }
            onCancel={() => setConfirmDialog(null)}
            onConfirm={() => {
              const cmdType =
                confirmDialog.action === 'pass' ? 'PASS_GENERATION' : 'END_TURN';
              setConfirmDialog(null);
              onCommand({ type: cmdType, playerId: viewer.id });
            }}
          />
        )}

      {confirmDialog?.kind === 'sellPatents' &&
        viewer &&
        confirmDialog.playerId === viewer.id && (
          <ConfirmDialogModal
            testId="sell-patents-confirm-modal"
            title="Sell Patents?"
            message="Are you sure you want to use Sell Patents to discard cards from hand for 1 M€ each?"
            onCancel={() => setConfirmDialog(null)}
            onConfirm={() => {
              setConfirmDialog(null);
              resetCamera();
              onCommand({
                type: 'STANDARD_PROJECT',
                playerId: viewer.id,
                projectId: 'sell_patents',
              });
            }}
          />
        )}
    </main>
  );
};
