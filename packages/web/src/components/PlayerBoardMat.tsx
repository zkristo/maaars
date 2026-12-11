import React, { useState } from 'react';
import { CardDef, getCardOrThrow, Resource } from '@maaars/cards';
import {
  getGreeneryPlantCost,
  getPaymentCapabilities,
  PlayerColor,
  PlayerCommand,
  PlayerView,
} from '@maaars/engine';
import { buildWsrvAssetUrl, TABLETOP_ASSET_URLS } from '../utils/tabletopAssets';
import { viewToQueryState } from '../utils/viewHelpers';
import { PLAYER_COLOR_HEX, ResourceBadge } from './ResourceIcons';

const PLAYER_BOARD_W = 2062;
const PLAYER_BOARD_H = 1500;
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

function getProdSlotRect(resource: Resource, slot: number): { x: number; y: number } {
  switch (resource) {
    case 'megacredits':
      if (slot <= -1) return { x: 405 + (slot + 5) * 79.5, y: 537 };
      if (slot <= 5) return { x: 325 + slot * 79.5, y: 618 };
      return { x: 405 + (slot - 6) * 79.5, y: 699 };
    case 'steel':
      return slot <= 5
        ? { x: 898 + slot * 79.5, y: 538 }
        : { x: 978 + (slot - 6) * 79.5, y: 619 };
    case 'titanium':
      return slot <= 5
        ? { x: 1464 + slot * 79.5, y: 538 }
        : { x: 1544 + (slot - 6) * 79.5, y: 619 };
    case 'plants':
      return slot <= 5
        ? { x: 154 + slot * 79.5, y: 862 }
        : { x: 234 + (slot - 6) * 79.5, y: 943 };
    case 'energy':
      return slot <= 5
        ? { x: 805 + slot * 79.5, y: 862 }
        : { x: 885 + (slot - 6) * 79.5, y: 943 };
    case 'heat':
      return slot <= 5
        ? { x: 1420 + slot * 79.5, y: 862 }
        : { x: 1500 + (slot - 6) * 79.5, y: 943 };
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
  const goldShown = Math.min(10, gold);
  const overflow = gold > 10 ? (gold - 10) * 10 : 0;

  if (amount <= 0) return null;

  return (
    <div className="flex flex-wrap items-center gap-1">
      {Array.from({ length: goldShown }).map((_, i) => (
        <span
          key={`g-${i}`}
          data-cube-tier="gold"
          title="10 Resource Cube (Gold Crystal)"
          style={{
            transform: `rotate(${CUBE_ROTATIONS[i % CUBE_ROTATIONS.length]}deg)`,
            background:
              'linear-gradient(135deg, rgba(254,240,138,0.72) 0%, rgba(250,204,21,0.58) 48%, rgba(180,83,9,0.72) 100%)',
          }}
          className={`${
            compact ? 'h-3 w-3 sm:h-3.5 sm:w-3.5' : 'h-3.5 w-3.5 sm:h-4 sm:w-4'
          } inline-block shrink-0 rounded-[3px] border border-yellow-100/90 shadow-[0_2px_5px_rgba(0,0,0,0.78),inset_0_1px_1px_rgba(255,255,255,0.85)] backdrop-blur-[1px]`}
        />
      ))}
      {overflow > 0 && (
        <span className="rounded border border-amber-300/70 bg-amber-950/90 px-1 font-mono text-[9px] font-black text-amber-200 shadow">
          +{overflow}
        </span>
      )}
      {Array.from({ length: silver }).map((_, i) => (
        <span
          key={`s-${i}`}
          data-cube-tier="silver"
          title="5 Resource Cube (Silver Crystal)"
          style={{
            transform: `rotate(${CUBE_ROTATIONS[(goldShown + i) % CUBE_ROTATIONS.length]}deg)`,
            background:
              'linear-gradient(135deg, rgba(255,255,255,0.76) 0%, rgba(226,232,240,0.52) 48%, rgba(100,116,139,0.68) 100%)',
          }}
          className={`${
            compact ? 'h-2.5 w-2.5 sm:h-3 sm:w-3' : 'h-3 w-3 sm:h-3.5 sm:w-3.5'
          } inline-block shrink-0 rounded-[3px] border border-white/95 shadow-[0_2px_5px_rgba(0,0,0,0.78),inset_0_1px_1px_rgba(255,255,255,0.9)] backdrop-blur-[1px]`}
        />
      ))}
      {Array.from({ length: copper }).map((_, i) => (
        <span
          key={`c-${i}`}
          data-cube-tier="copper"
          title="1 Resource Cube (Copper Crystal)"
          style={{
            transform: `rotate(${CUBE_ROTATIONS[(goldShown + silver + i) % CUBE_ROTATIONS.length]}deg)`,
            background:
              'linear-gradient(135deg, rgba(254,215,170,0.74) 0%, rgba(234,88,12,0.56) 48%, rgba(124,45,18,0.72) 100%)',
          }}
          className={`${
            compact ? 'h-2 w-2 sm:h-2.5 sm:w-2.5' : 'h-2.5 w-2.5 sm:h-3 sm:w-3'
          } inline-block shrink-0 rounded-[3px] border border-orange-200/90 shadow-[0_2px_5px_rgba(0,0,0,0.78),inset_0_1px_1px_rgba(255,255,255,0.7)] backdrop-blur-[1px]`}
        />
      ))}
    </div>
  );
};

const FallbackMetalPlayerBoard: React.FC<{
  view: PlayerView;
  inspectedId: string;
  playerColor: PlayerColor;
  caps: ReturnType<typeof getPaymentCapabilities>;
  plantCost: number;
  canConvertPlants: boolean;
  canConvertHeat: boolean;
  compact: boolean;
  onCommand?: (cmd: PlayerCommand) => void;
}> = ({
  view,
  inspectedId,
  playerColor,
  caps,
  plantCost,
  canConvertPlants,
  canConvertHeat,
  compact,
  onCommand,
}) => {
  const inspected = view.players.find((p) => p.id === inspectedId) ?? view.players[0];
  const colorHex = PLAYER_COLOR_HEX[playerColor].bg;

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
              {key === 'steel' && (
                <span className={`text-[10px] font-mono font-bold ${caps.steelValue > 2 ? 'text-emerald-300' : 'text-zinc-300'}`}>
                  1 = {caps.steelValue} M€
                </span>
              )}
              {key === 'titanium' && (
                <span className={`text-[10px] font-mono font-bold ${caps.titaniumValue > 3 ? 'text-emerald-300' : 'text-zinc-300'}`}>
                  1 = {caps.titaniumValue} M€
                </span>
              )}
              {key === 'plants' &&
                (canConvertPlants && onCommand ? (
                  <button
                    type="button"
                    onClick={() => onCommand({ type: 'CONVERT_PLANTS', playerId: inspected.id })}
                    className="rounded border border-emerald-400 bg-emerald-500/25 px-1.5 py-0.5 text-[10px] font-extrabold text-emerald-200"
                  >
                    {plantCost} 🌿 → 🌳
                  </button>
                ) : (
                  <span className="text-[10px] font-semibold text-zinc-400">{plantCost} 🌿 → 🌳</span>
                ))}
              {key === 'heat' &&
                (canConvertHeat && onCommand ? (
                  <button
                    type="button"
                    onClick={() => onCommand({ type: 'CONVERT_HEAT', playerId: inspected.id })}
                    className="rounded border border-orange-400 bg-orange-500/25 px-1.5 py-0.5 text-[10px] font-extrabold text-orange-200"
                  >
                    8 🔥 → +2°C
                  </button>
                ) : (
                  <span className="text-[10px] font-semibold text-zinc-400">8 🔥 → +2°C</span>
                ))}
            </div>

            <div data-testid={`prod-track-${key}`} className="tm-prod-box flex items-center justify-between gap-1 rounded px-1 py-0.5">
              <div className="grid min-w-0 flex-1 grid-cols-11 items-center gap-[1px]">
                {slots.map((n) => (
                  <div key={n} className="flex items-center justify-center">
                    {n === onesSlot ? (
                      <span
                        data-testid={`prod-marker-${key}`}
                        style={{ backgroundColor: colorHex }}
                        className="inline-flex h-4 min-w-[14px] items-center justify-center rounded-[2px] border border-white px-0.5 font-mono text-[8.5px] font-black text-white"
                      >
                        {n}
                      </span>
                    ) : tensBonus > 0 && n === 10 ? (
                      <span className="inline-flex h-4 items-center justify-center rounded-[2px] border border-amber-200 bg-amber-600/90 px-0.5 font-mono text-[7.5px] font-black text-white">
                        +{tensBonus}
                      </span>
                    ) : (
                      <span className="font-mono text-[8px] text-amber-100/55">{n}</span>
                    )}
                  </div>
                ))}
              </div>
              <span className="shrink-0 rounded bg-black/45 px-1 font-mono text-[10px] font-extrabold text-amber-100">
                {prod >= 0 ? `+${prod}` : prod}
              </span>
            </div>

            <div
              data-testid={`cube-well-${key}`}
              className={`tm-cube-well flex items-center justify-between gap-1.5 rounded-md border border-zinc-800/90 px-2 py-1 ${
                compact ? 'min-h-[42px]' : 'min-h-[54px]'
              }`}
            >
              <CubeCluster amount={stock} compact={compact} />
              <span className="shrink-0 font-display text-sm font-black text-zinc-100">{stock}</span>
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

  const queryState = viewToQueryState(view);
  const viewer = view.players.find((p) => p.id === view.viewerId);
  const inspected =
    view.players.find((p) => p.id === inspectedPlayerId) ?? viewer ?? view.players[0];

  const corp = inspected.corporationId ? getCardOrThrow(inspected.corporationId) : null;
  const isFirstPlayer = view.players[view.firstPlayerIndex]?.id === inspected.id;
  const palette = PLAYER_COLOR_HEX[inspected.color];
  const colorHex = palette.bg;

  const caps = getPaymentCapabilities(queryState, inspected.id, { cost: 0 });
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
              style={{ backgroundColor: colorHex }}
              className="h-3.5 w-3.5 rounded-[2px] border border-white/80 shadow"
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
          caps={caps}
          plantCost={plantCost}
          canConvertPlants={canConvertPlants}
          canConvertHeat={canConvertHeat}
          compact={compact}
          onCommand={onCommand}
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
                className="absolute flex flex-col justify-between p-[1.2%]"
              >
                <div className="flex items-start justify-between gap-1">
                  <div className="min-w-0 flex-1 pr-1">
                    <CubeCluster amount={stock} compact={compact} />
                  </div>
                  <span className="shrink-0 rounded bg-zinc-950/88 px-1.5 py-0.5 font-display text-[10px] font-black text-zinc-100 shadow ring-1 ring-white/25 sm:text-xs">
                    {stock}
                  </span>
                </div>

                {/* Live conversion modifiers & interactive conversion triggers */}
                <div className="flex items-end justify-between gap-1">
                  {key === 'steel' &&
                    (caps.steelValue > 2 ? (
                      <span className="rounded border border-emerald-400 bg-emerald-950/90 px-1.5 py-0.5 font-mono text-[9.5px] font-black text-emerald-200 shadow">
                        1 = {caps.steelValue} M€
                      </span>
                    ) : (
                      <span className="sr-only">1 = {caps.steelValue} M€</span>
                    ))}

                  {key === 'titanium' &&
                    (caps.titaniumValue > 3 ? (
                      <span className="rounded border border-emerald-400 bg-emerald-950/90 px-1.5 py-0.5 font-mono text-[9.5px] font-black text-emerald-200 shadow">
                        1 = {caps.titaniumValue} M€
                      </span>
                    ) : (
                      <span className="sr-only">1 = {caps.titaniumValue} M€</span>
                    ))}

                  {key === 'plants' && canConvertPlants && onCommand && (
                    <button
                      type="button"
                      onClick={() =>
                        onCommand({ type: 'CONVERT_PLANTS', playerId: inspected.id })
                      }
                      className="rounded border-2 border-emerald-300 bg-emerald-900/95 px-2 py-0.5 text-[10px] font-black text-emerald-100 shadow-lg hover:bg-emerald-700"
                    >
                      {plantCost} 🌿 → 🌳
                    </button>
                  )}

                  {key === 'energy' && (
                    <span
                      data-testid="energy-to-heat-arrow"
                      title="Unspent Energy becomes Heat at end of generation"
                      className="pointer-events-none ml-auto h-3 w-3 rounded-full bg-amber-400/20"
                    />
                  )}

                  {key === 'heat' && canConvertHeat && onCommand && (
                    <button
                      type="button"
                      onClick={() =>
                        onCommand({ type: 'CONVERT_HEAT', playerId: inspected.id })
                      }
                      className="rounded border-2 border-orange-300 bg-orange-900/95 px-2 py-0.5 text-[10px] font-black text-orange-100 shadow-lg hover:bg-orange-700"
                    >
                      8 🔥 → +2°C
                    </button>
                  )}
                </div>
              </div>
            );
          })}

          {/* 6 Physical Brown Production Track Overlays */}
          {COMPARTMENT_ORDER.map(({ key }) => {
            const prod = inspected.production[key];
            const clampedSlot = Math.min(10, Math.max(-5, prod));
            const onesSlot = prod < 0 ? clampedSlot : prod <= 10 ? prod : prod % 10;
            const tensBonus = prod > 10 ? Math.floor(prod / 10) * 10 : 0;
            const markerRect = getProdSlotRect(key, onesSlot);
            const tenRect = tensBonus > 0 ? getProdSlotRect(key, 10) : null;

            return (
              <div
                key={`prod-${key}`}
                data-testid={`prod-track-${key}`}
                className="pointer-events-none absolute inset-0"
              >
                <div
                  style={{
                    left: `${(markerRect.x / PLAYER_BOARD_W) * 100}%`,
                    top: `${(markerRect.y / PLAYER_BOARD_H) * 100}%`,
                    width: `${(75 / PLAYER_BOARD_W) * 100}%`,
                    height: `${(70 / PLAYER_BOARD_H) * 100}%`,
                  }}
                  className="absolute p-[1px]"
                >
                  <span
                    data-testid={`prod-marker-${key}`}
                    style={{
                      background: `linear-gradient(135deg, rgba(255,255,255,0.42) 0%, ${palette.glass} 42%, ${palette.shadow} 100%)`,
                      borderColor: palette.edge,
                    }}
                    className="flex h-full w-full items-center justify-center rounded-[4px] border-2 shadow-[0_2px_6px_rgba(0,0,0,0.75),inset_0_1px_1px_rgba(255,255,255,0.65)]"
                    title={`${key} production: ${prod}`}
                  >
                    <span className="sr-only">{onesSlot}</span>
                  </span>
                </div>

                {tenRect && (
                  <div
                    style={{
                      left: `${(tenRect.x / PLAYER_BOARD_W) * 100}%`,
                      top: `${(tenRect.y / PLAYER_BOARD_H) * 100}%`,
                      width: `${(75 / PLAYER_BOARD_W) * 100}%`,
                      height: `${(70 / PLAYER_BOARD_H) * 100}%`,
                    }}
                    className="absolute p-[1px]"
                  >
                    <span
                      style={{
                        background: `linear-gradient(135deg, rgba(255,255,255,0.42) 0%, ${palette.glass} 42%, ${palette.shadow} 100%)`,
                        borderColor: palette.edge,
                      }}
                      className="relative flex h-full w-full items-center justify-center rounded-[4px] border-2 shadow-[0_2px_6px_rgba(0,0,0,0.75),inset_0_1px_1px_rgba(255,255,255,0.65)]"
                      title={`+${tensBonus} production tier`}
                    >
                      <span className="font-mono text-[8px] font-black text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)] sm:text-[10px]">
                        +{tensBonus}
                      </span>
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
