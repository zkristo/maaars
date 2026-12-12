import React, { useState } from 'react';
import { CardDef, getCardOrThrow, Resource } from '@maaars/cards';
import {
  getGreeneryPlantCost,
  PlayerColor,
  PlayerCommand,
  PlayerView,
} from '@maaars/engine';
import { buildWsrvAssetUrl, TABLETOP_ASSET_URLS } from '../utils/tabletopAssets';
import { viewToQueryState } from '../utils/viewHelpers';
import { PLAYER_COLOR_HEX, ResourceBadge } from './ResourceIcons';

const PLAYER_BOARD_W = 2062;
const PLAYER_BOARD_H = 1500;
const PROD_CUBE_SIZE = 48;
const CUBE_ROTATIONS = [-6, 5, -3, 7, -4, 4];

const COMPARTMENT_ORDER: Array<{ key: Resource; label: string }> = [
  { key: 'megacredits', label: 'M€' },
  { key: 'steel', label: 'Steel' },
  { key: 'titanium', label: 'Titanium' },
  { key: 'plants', label: 'Plants' },
  { key: 'energy', label: 'Energy' },
  { key: 'heat', label: 'Heat' },
];

const WELL_RECTS: Record<Resource, { x: number; y: number; w: number; h: number }> = {
  megacredits: { x: 75, y: 75, w: 780, h: 420 },
  steel: { x: 880, y: 75, w: 535, h: 420 },
  titanium: { x: 1445, y: 75, w: 540, h: 420 },
  plants: { x: 75, y: 1075, w: 655, h: 340 },
  energy: { x: 762, y: 1075, w: 568, h: 340 },
  heat: { x: 1360, y: 1075, w: 625, h: 340 },
};

function getProdSlotCenter(resource: Resource, slot: number): { cx: number; cy: number } {
  switch (resource) {
    case 'megacredits':
      if (slot <= -1) return { cx: 443.5 + (slot + 5) * 79.25, cy: 573.5 };
      if (slot <= 5) return { cx: 364.0 + slot * 79.3, cy: 656.5 };
      return { cx: 443.0 + (slot - 6) * 79.5, cy: 739.5 };
    case 'steel':
      return slot <= 5
        ? { cx: 935.0 + slot * 79.4, cy: 575.5 }
        : { cx: 1014.5 + (slot - 6) * 79.6, cy: 658.5 };
    case 'titanium':
      return slot <= 5
        ? { cx: 1498.0 + slot * 79.3, cy: 575.5 }
        : { cx: 1577.0 + (slot - 6) * 79.6, cy: 658.5 };
    case 'plants':
      return slot <= 5
        ? { cx: 195.0 + slot * 79.2, cy: 900.5 }
        : { cx: 274.0 + (slot - 6) * 79.5, cy: 983.5 };
    case 'energy':
      return slot <= 5
        ? { cx: 840.0 + slot * 79.4, cy: 900.5 }
        : { cx: 920.0 + (slot - 6) * 79.5, cy: 983.5 };
    case 'heat':
      return slot <= 5
        ? { cx: 1458.5 + slot * 79.3, cy: 900.5 }
        : { cx: 1538.0 + (slot - 6) * 79.5, cy: 983.5 };
  }
}

/**
 * Decompose a numeric resource stock into physical Terraforming Mars 10/5/1 cubes.
 */
export function decomposeResourceCubes(amount: number): {
  gold: number;
  silver: number;
  copper: number;
} {
  const safe = Math.max(0, Math.floor(amount));
  const gold = Math.floor(safe / 10);
  const rem = safe % 10;
  const silver = Math.floor(rem / 5);
  const copper = rem % 5;
  return { gold, silver, copper };
}

const CubeCluster: React.FC<{ amount: number; compact: boolean }> = ({ amount, compact }) => {
  const { gold, silver, copper } = decomposeResourceCubes(amount);
  const totalCubes = gold + silver + copper;

  if (amount <= 0) return null;

  const dense = totalCubes > 22;
  const medium = !dense && totalCubes > 11;

  const goldCls = dense
    ? 'h-2 w-2 sm:h-2.5 sm:w-2.5'
    : medium || compact
      ? 'h-2.5 w-2.5 sm:h-3 sm:w-3'
      : 'h-3.5 w-3.5 sm:h-4 sm:w-4';
  const silverCls = dense
    ? 'h-1.5 w-1.5 sm:h-2 sm:w-2'
    : medium || compact
      ? 'h-2 w-2 sm:h-2.5 sm:w-2.5'
      : 'h-3 w-3 sm:h-3.5 sm:w-3.5';
  const copperCls = dense
    ? 'h-1.5 w-1.5'
    : medium || compact
      ? 'h-2 w-2'
      : 'h-2.5 w-2.5 sm:h-3 sm:w-3';

  return (
    <div
      className={`pointer-events-none flex flex-wrap content-start items-center ${
        dense || medium ? 'gap-0.5' : 'gap-1'
      }`}
    >
      {Array.from({ length: gold }).map((_, i) => (
        <span
          key={`g-${i}`}
          data-cube-tier="gold"
          title="10 Resource Cube (Gold Crystal)"
          style={{
            transform: `rotate(${CUBE_ROTATIONS[i % CUBE_ROTATIONS.length]}deg)`,
            background:
              'linear-gradient(135deg, rgba(254,240,138,0.86) 0%, rgba(250,204,21,0.74) 48%, rgba(180,83,9,0.86) 100%)',
          }}
          className={`${goldCls} inline-block shrink-0 rounded-[3px] border border-yellow-100/90 shadow-[0_2px_5px_rgba(0,0,0,0.78),inset_0_1px_1px_rgba(255,255,255,0.85)]`}
        />
      ))}
      {Array.from({ length: silver }).map((_, i) => (
        <span
          key={`s-${i}`}
          data-cube-tier="silver"
          title="5 Resource Cube (Silver Crystal)"
          style={{
            transform: `rotate(${CUBE_ROTATIONS[(gold + i) % CUBE_ROTATIONS.length]}deg)`,
            background:
              'linear-gradient(135deg, rgba(255,255,255,0.88) 0%, rgba(226,232,240,0.72) 48%, rgba(100,116,139,0.84) 100%)',
          }}
          className={`${silverCls} inline-block shrink-0 rounded-[3px] border border-white/95 shadow-[0_2px_5px_rgba(0,0,0,0.78),inset_0_1px_1px_rgba(255,255,255,0.9)]`}
        />
      ))}
      {Array.from({ length: copper }).map((_, i) => (
        <span
          key={`c-${i}`}
          data-cube-tier="copper"
          title="1 Resource Cube (Copper Crystal)"
          style={{
            transform: `rotate(${CUBE_ROTATIONS[(gold + silver + i) % CUBE_ROTATIONS.length]}deg)`,
            background:
              'linear-gradient(135deg, rgba(254,215,170,0.88) 0%, rgba(234,88,12,0.74) 48%, rgba(124,45,18,0.86) 100%)',
          }}
          className={`${copperCls} inline-block shrink-0 rounded-[3px] border border-orange-200/90 shadow-[0_2px_5px_rgba(0,0,0,0.78),inset_0_1px_1px_rgba(255,255,255,0.75)]`}
        />
      ))}
    </div>
  );
};

const FallbackMetalPlayerBoard: React.FC<{
  view: PlayerView;
  inspectedId: string;
  playerColor: PlayerColor;
  canConvertPlants: boolean;
  canConvertHeat: boolean;
  compact: boolean;
  onRequestConversion: (kind: 'plants' | 'heat') => void;
}> = ({
  view,
  inspectedId,
  playerColor,
  canConvertPlants,
  canConvertHeat,
  compact,
  onRequestConversion,
}) => {
  const inspected = view.players.find((p) => p.id === inspectedId) ?? view.players[0];
  const palette = PLAYER_COLOR_HEX[playerColor];

  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {COMPARTMENT_ORDER.map(({ key, label }) => {
        const stock = inspected.stock[key];
        const prod = inspected.production[key];
        const isEnergy = key === 'energy';
        const slots =
          key === 'megacredits' && prod < 0
            ? [-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5]
            : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
        const onesSlot = prod < 0 ? prod : prod <= 10 ? prod : prod % 10;
        const tensBonus = prod > 10 ? Math.floor(prod / 10) * 10 : 0;

        return (
          <div
            key={key}
            className={`relative flex flex-col gap-1.5 rounded-lg border border-zinc-700/70 bg-zinc-900/65 p-1.5 shadow-inner ${
              isEnergy ? 'z-10' : ''
            }`}
          >
            <div className="flex items-center justify-between gap-1">
              <div className="flex min-w-0 items-center gap-1.5">
                <ResourceBadge resource={key} size={20} />
                <span className="truncate font-display text-[11px] font-extrabold uppercase tracking-wide text-zinc-200">
                  {label}
                </span>
              </div>
              {key === 'megacredits' && <span className="text-[10px] font-mono text-zinc-400">min -5</span>}
            </div>

            <div data-testid={`prod-track-${key}`} className="tm-prod-box flex items-center justify-between gap-1 rounded px-1 py-0.5">
              <div className="grid min-w-0 flex-1 grid-cols-11 items-center gap-[1px]">
                {slots.map((n) => (
                  <div key={n} className="flex items-center justify-center">
                    {n === onesSlot ? (
                      <span
                        data-testid={`prod-marker-${key}`}
                        style={{
                          background: `linear-gradient(135deg, ${palette.light} 0%, ${palette.glass} 48%, ${palette.shadow} 100%)`,
                          borderColor: palette.edge,
                        }}
                        className="inline-flex h-4 min-w-[14px] items-center justify-center rounded-[3px] border px-0.5 font-mono text-[8.5px] font-black text-white shadow-[0_2px_4px_rgba(0,0,0,0.75)]"
                      >
                        <span className="sr-only">{n}</span>
                      </span>
                    ) : tensBonus > 0 && n === 10 ? (
                      <span
                        style={{
                          background: `linear-gradient(135deg, ${palette.light} 0%, ${palette.glass} 48%, ${palette.shadow} 100%)`,
                          borderColor: palette.edge,
                        }}
                        className="inline-flex h-4 min-w-[14px] items-center justify-center rounded-[3px] border px-0.5 shadow-[0_2px_4px_rgba(0,0,0,0.75)]"
                      >
                        <span className="sr-only">+{tensBonus}</span>
                      </span>
                    ) : (
                      <span className="font-mono text-[8px] text-amber-100/55">{n}</span>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div
              data-testid={`cube-well-${key}`}
              className={`tm-cube-well relative flex items-start justify-start overflow-hidden rounded-md border border-zinc-800/90 px-2 py-1 ${
                compact ? 'min-h-[42px]' : 'min-h-[54px]'
              }`}
            >
              <CubeCluster amount={stock} compact={compact} />
              {key === 'plants' && (
                <button
                  type="button"
                  data-testid="mat-convert-plants"
                  aria-label="Convert Plants to Greenery"
                  onClick={() => {
                    if (canConvertPlants) onRequestConversion('plants');
                  }}
                  className={`absolute inset-0 bg-transparent ${
                    canConvertPlants ? 'cursor-pointer' : 'cursor-default'
                  }`}
                />
              )}
              {key === 'heat' && (
                <button
                  type="button"
                  data-testid="mat-convert-heat"
                  aria-label="Convert 8 Heat to raise Temperature"
                  onClick={() => {
                    if (canConvertHeat) onRequestConversion('heat');
                  }}
                  className={`absolute inset-0 bg-transparent ${
                    canConvertHeat ? 'cursor-pointer' : 'cursor-default'
                  }`}
                />
              )}
            </div>

            {isEnergy && (
              <div
                data-testid="energy-to-heat-arrow"
                className="pointer-events-none absolute -right-3 top-1/2 z-20 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full border border-amber-200/80 bg-gradient-to-r from-purple-700 via-red-600 to-orange-500 text-[10px] font-black text-white"
              >
                →
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};

export const PlayerBoardMat: React.FC<{
  view: PlayerView;
  inspectedPlayerId: string;
  canAct?: boolean;
  compact?: boolean;
  bare?: boolean;
  onInspectCard?: (card: CardDef) => void;
  onCommand?: (cmd: PlayerCommand) => void;
}> = ({
  view,
  inspectedPlayerId,
  canAct = false,
  compact = false,
  bare = false,
  onInspectCard,
  onCommand,
}) => {
  const [bgStage, setBgStage] = useState<'wsrv' | 'direct' | 'metal'>('wsrv');
  const [confirmConversion, setConfirmConversion] = useState<'plants' | 'heat' | null>(null);

  const queryState = viewToQueryState(view);
  const viewer = view.players.find((p) => p.id === view.viewerId);
  const inspected =
    view.players.find((p) => p.id === inspectedPlayerId) ?? viewer ?? view.players[0];

  const corp = inspected.corporationId ? getCardOrThrow(inspected.corporationId) : null;
  const isFirstPlayer = view.players[view.firstPlayerIndex]?.id === inspected.id;
  const palette = PLAYER_COLOR_HEX[inspected.color];
  const colorHex = palette.bg;

  const plantCost = getGreeneryPlantCost(queryState, inspected.id);
  const isViewingSelf = viewer?.id === inspected.id;

  const canConvertPlants = Boolean(
    isViewingSelf &&
      canAct &&
      !view.pendingPrompt &&
      view.phase === 'ACTION_PHASE' &&
      inspected.stock.plants >= plantCost &&
      onCommand,
  );

  const canConvertHeat = Boolean(
    isViewingSelf &&
      canAct &&
      !view.pendingPrompt &&
      view.phase === 'ACTION_PHASE' &&
      inspected.stock.heat >= 8 &&
      view.globals.temperature < 8 &&
      onCommand,
  );

  const playerBoardUrl =
    bgStage === 'wsrv'
      ? buildWsrvAssetUrl(TABLETOP_ASSET_URLS.playerBoard, 1400, 88)
      : TABLETOP_ASSET_URLS.playerBoard;

  return (
    <section
      data-testid="player-board-mat"
      style={bare ? undefined : { borderTopColor: colorHex }}
      className={
        bare
          ? 'w-full'
          : 'tm-player-board rounded-xl border border-zinc-700/80 border-t-4 p-1.5 sm:p-2'
      }
    >
      {!compact && !bare && (
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 border-b border-zinc-700/60 pb-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span
              style={{
                background: `linear-gradient(135deg, ${palette.light} 0%, ${palette.glass} 48%, ${palette.shadow} 100%)`,
                borderColor: palette.edge,
              }}
              className="h-3.5 w-3.5 rounded-[3px] border shadow"
              title={`${inspected.name} color`}
            />
            <span className="font-display text-xs font-black uppercase tracking-wider text-zinc-100">
              {inspected.name}
            </span>
            {corp && (
              <button
                type="button"
                onClick={() => onInspectCard?.(corp)}
                className="rounded border border-amber-500/50 bg-amber-950/50 px-2 py-0.5 font-display text-[10px] font-bold uppercase text-amber-200 hover:border-amber-300"
              >
                {corp.name}
              </button>
            )}
            {isFirstPlayer && (
              <span
                title="First Player Token"
                className="rounded border border-amber-300/70 bg-amber-500/20 px-1.5 py-0.5 font-mono text-[10px] font-black text-amber-300"
              >
                [1] 1st
              </span>
            )}
            <span className="rounded border border-orange-400/50 bg-orange-950/60 px-1.5 py-0.5 font-display text-[10px] font-black text-orange-200">
              TR {inspected.tr}
            </span>
          </div>
          <div className="text-[10px] font-semibold text-zinc-400">
            10 Gold · 5 Silver · 1 Copper
          </div>
        </div>
      )}

      {bgStage === 'metal' ? (
        <FallbackMetalPlayerBoard
          view={view}
          inspectedId={inspected.id}
          playerColor={inspected.color}
          canConvertPlants={canConvertPlants}
          canConvertHeat={canConvertHeat}
          compact={compact}
          onRequestConversion={(kind) => setConfirmConversion(kind)}
        />
      ) : (
        <div
          className={
            bare
              ? 'relative aspect-[2062/1500] w-full overflow-hidden'
              : 'relative aspect-[2062/1500] w-full overflow-hidden rounded-lg border border-zinc-700/80 shadow-xl'
          }
        >
          <img
            src={playerBoardUrl}
            alt="Original Terraforming Mars Player Board"
            onError={() => setBgStage((s) => (s === 'wsrv' ? 'direct' : 'metal'))}
            className="block h-full w-full select-none object-cover"
          />

          {/* 6 Physical Resource Cube Wells */}
          {COMPARTMENT_ORDER.map(({ key }) => {
            const rect = WELL_RECTS[key];
            const stock = inspected.stock[key];
            return (
              <div
                key={`well-${key}`}
                data-testid={`cube-well-${key}`}
                style={{
                  left: `${(rect.x / PLAYER_BOARD_W) * 100}%`,
                  top: `${(rect.y / PLAYER_BOARD_H) * 100}%`,
                  width: `${(rect.w / PLAYER_BOARD_W) * 100}%`,
                  height: `${(rect.h / PLAYER_BOARD_H) * 100}%`,
                }}
                className="absolute overflow-hidden p-[1.5%]"
              >
                <CubeCluster amount={stock} compact={compact} />

                {key === 'plants' && (
                  <button
                    type="button"
                    data-testid="mat-convert-plants"
                    aria-label={`Convert ${plantCost} Plants to Greenery`}
                    title={
                      canConvertPlants
                        ? `Tap to spend ${plantCost} Plants for a Greenery`
                        : `${plantCost} Plants → Greenery`
                    }
                    onClick={() => {
                      if (canConvertPlants) setConfirmConversion('plants');
                    }}
                    className={`absolute inset-0 z-10 h-full w-full bg-transparent ${
                      canConvertPlants ? 'cursor-pointer' : 'cursor-default'
                    }`}
                  />
                )}

                {key === 'energy' && (
                  <span
                    data-testid="energy-to-heat-arrow"
                    title="Unspent Energy becomes Heat at end of generation"
                    className="pointer-events-none absolute right-[2%] top-[2%] h-3 w-3 rounded-full bg-amber-400/20"
                  />
                )}

                {key === 'heat' && (
                  <button
                    type="button"
                    data-testid="mat-convert-heat"
                    aria-label="Convert 8 Heat to raise Temperature"
                    title={
                      canConvertHeat
                        ? 'Tap to spend 8 Heat to raise Temperature (+2°C)'
                        : '8 Heat → +2°C Temperature'
                    }
                    onClick={() => {
                      if (canConvertHeat) setConfirmConversion('heat');
                    }}
                    className={`absolute inset-0 z-10 h-full w-full bg-transparent ${
                      canConvertHeat ? 'cursor-pointer' : 'cursor-default'
                    }`}
                  />
                )}
              </div>
            );
          })}

          {/* 6 Physical Brown Production Track Overlays */}
          {COMPARTMENT_ORDER.map(({ key }) => {
            const prod = inspected.production[key];
            const clampedSlot = Math.min(10, Math.max(-5, prod));
            const onesSlot = prod < 0 ? clampedSlot : prod <= 10 ? prod : prod % 10;
            const tensCount = prod > 10 ? Math.floor(prod / 10) : 0;
            const tensBonus = tensCount * 10;
            const markerCenter = getProdSlotCenter(key, onesSlot);
            const tenCenter = tensCount > 0 ? getProdSlotCenter(key, 10) : null;
            const stackShown = Math.min(3, tensCount);

            return (
              <div
                key={`prod-${key}`}
                data-testid={`prod-track-${key}`}
                className="pointer-events-none absolute inset-0"
              >
                <span
                  data-testid={`prod-marker-${key}`}
                  style={{
                    left: `${((markerCenter.cx - PROD_CUBE_SIZE / 2) / PLAYER_BOARD_W) * 100}%`,
                    top: `${((markerCenter.cy - PROD_CUBE_SIZE / 2) / PLAYER_BOARD_H) * 100}%`,
                    width: `${(PROD_CUBE_SIZE / PLAYER_BOARD_W) * 100}%`,
                    height: `${(PROD_CUBE_SIZE / PLAYER_BOARD_H) * 100}%`,
                    background: `linear-gradient(135deg, ${palette.light} 0%, ${palette.glass} 48%, ${palette.shadow} 100%)`,
                    borderColor: palette.edge,
                  }}
                  className="absolute flex items-center justify-center rounded-[3px] border shadow-[0_2px_5px_rgba(0,0,0,0.78),inset_0_1px_1px_rgba(255,255,255,0.85)]"
                  title={`${key} production: ${prod}`}
                >
                  <span className="sr-only">{onesSlot}</span>
                </span>

                {tenCenter &&
                  Array.from({ length: stackShown }).map((_, idx) => (
                    <span
                      key={`ten-${idx}`}
                      style={{
                        left: `${
                          ((tenCenter.cx - PROD_CUBE_SIZE / 2 + idx * 8) / PLAYER_BOARD_W) * 100
                        }%`,
                        top: `${
                          ((tenCenter.cy - PROD_CUBE_SIZE / 2 - idx * 6) / PLAYER_BOARD_H) * 100
                        }%`,
                        width: `${(PROD_CUBE_SIZE / PLAYER_BOARD_W) * 100}%`,
                        height: `${(PROD_CUBE_SIZE / PLAYER_BOARD_H) * 100}%`,
                        background: `linear-gradient(135deg, ${palette.light} 0%, ${palette.glass} 48%, ${palette.shadow} 100%)`,
                        borderColor: palette.edge,
                      }}
                      className="absolute flex items-center justify-center rounded-[3px] border shadow-[0_2px_5px_rgba(0,0,0,0.78),inset_0_1px_1px_rgba(255,255,255,0.85)]"
                      title={`+${tensBonus} production tier`}
                    >
                      {idx === 0 && <span className="sr-only">+{tensBonus}</span>}
                    </span>
                  ))}
              </div>
            );
          })}
        </div>
      )}

      {/* Confirmation Dialog for Full-Well Plant / Heat Conversion */}
      {confirmConversion && (
        <div
          data-testid="conversion-confirm-modal"
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setConfirmConversion(null)}
        >
          <div
            className="w-full max-w-xs rounded-xl border border-amber-400/60 bg-zinc-900 p-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-display text-sm font-black uppercase tracking-wide text-amber-300">
              {confirmConversion === 'heat' ? 'Increase Temperature?' : 'Place Greenery?'}
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-zinc-200">
              {confirmConversion === 'heat'
                ? 'Are you sure you want to spend 8 Heat to raise Temperature (+2°C)?'
                : `Are you sure you want to spend ${plantCost} Plants to place a Greenery tile?`}
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmConversion(null)}
                className="rounded-md border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-bold text-zinc-200 hover:border-zinc-500"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const cmdType =
                    confirmConversion === 'heat' ? 'CONVERT_HEAT' : 'CONVERT_PLANTS';
                  setConfirmConversion(null);
                  onCommand?.({ type: cmdType, playerId: inspected.id });
                }}
                className="rounded-md bg-amber-500 px-3.5 py-1.5 text-xs font-black text-zinc-950 hover:bg-amber-400"
              >
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
