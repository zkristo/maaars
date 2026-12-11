import React from 'react';
import { CardDef, getCardOrThrow, Resource } from '@maaars/cards';
import {
  getGreeneryPlantCost,
  getPaymentCapabilities,
  PlayerColor,
  PlayerCommand,
  PlayerView,
} from '@maaars/engine';
import { viewToQueryState } from '../utils/viewHelpers';
import { PLAYER_COLOR_HEX, ResourceBadge } from './ResourceIcons';

const CUBE_ROTATIONS = [-6, 5, -3, 7, -4, 4];

const COMPARTMENT_ORDER: Array<{ key: Resource; label: string }> = [
  { key: 'megacredits', label: 'M€' },
  { key: 'steel', label: 'Steel' },
  { key: 'titanium', label: 'Titanium' },
  { key: 'plants', label: 'Plants' },
  { key: 'energy', label: 'Energy' },
  { key: 'heat', label: 'Heat' },
];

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

const CubeWell: React.FC<{
  amount: number;
  resource: Resource;
  compact: boolean;
}> = ({ amount, resource, compact }) => {
  const { gold, silver, copper } = decomposeResourceCubes(amount);
  const goldShown = Math.min(10, gold);
  const overflow = gold > 10 ? (gold - 10) * 10 : 0;

  return (
    <div
      data-testid={`cube-well-${resource}`}
      className={`tm-cube-well flex items-center justify-between gap-1.5 rounded-md border border-zinc-800/90 px-2 py-1 ${
        compact ? 'min-h-[42px]' : 'min-h-[54px]'
      }`}
    >
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
        {amount <= 0 ? (
          <span className="text-[10px] font-semibold italic text-zinc-600">Empty</span>
        ) : (
          <>
            {Array.from({ length: goldShown }).map((_, i) => (
              <span
                key={`g-${i}`}
                data-cube-tier="gold"
                title="10 Resource Cube (Gold)"
                style={{ transform: `rotate(${CUBE_ROTATIONS[i % CUBE_ROTATIONS.length]}deg)` }}
                className={`${
                  compact ? 'h-3.5 w-3.5' : 'h-4 w-4'
                } inline-block shrink-0 rounded-[2px] border border-yellow-100/80 bg-gradient-to-br from-yellow-200 via-amber-400 to-yellow-800 shadow-[0_2px_3px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.7)]`}
              />
            ))}
            {overflow > 0 && (
              <span className="rounded border border-amber-300/60 bg-amber-900/80 px-1 font-mono text-[9px] font-black text-amber-200">
                +{overflow}
              </span>
            )}
            {Array.from({ length: silver }).map((_, i) => (
              <span
                key={`s-${i}`}
                data-cube-tier="silver"
                title="5 Resource Cube (Silver)"
                style={{
                  transform: `rotate(${CUBE_ROTATIONS[(goldShown + i) % CUBE_ROTATIONS.length]}deg)`,
                }}
                className={`${
                  compact ? 'h-3 w-3' : 'h-3.5 w-3.5'
                } inline-block shrink-0 rounded-[2px] border border-white/85 bg-gradient-to-br from-white via-slate-300 to-slate-600 shadow-[0_2px_3px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.8)]`}
              />
            ))}
            {Array.from({ length: copper }).map((_, i) => (
              <span
                key={`c-${i}`}
                data-cube-tier="copper"
                title="1 Resource Cube (Copper)"
                style={{
                  transform: `rotate(${CUBE_ROTATIONS[(goldShown + silver + i) % CUBE_ROTATIONS.length]}deg)`,
                }}
                className={`${
                  compact ? 'h-2.5 w-2.5' : 'h-3 w-3'
                } inline-block shrink-0 rounded-[2px] border border-orange-200/75 bg-gradient-to-br from-orange-200 via-orange-500 to-amber-950 shadow-[0_2px_3px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.55)]`}
              />
            ))}
          </>
        )}
      </div>

      <span className="shrink-0 font-display text-sm font-black text-zinc-100 drop-shadow">
        {amount}
      </span>
    </div>
  );
};

const ProductionTrack: React.FC<{
  resource: Resource;
  production: number;
  playerColor: PlayerColor;
}> = ({ resource, production, playerColor }) => {
  const slots =
    resource === 'megacredits' && production < 0
      ? [-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5]
      : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  const onesSlot = production < 0 ? production : production <= 10 ? production : production % 10;
  const tensBonus = production > 10 ? Math.floor(production / 10) * 10 : 0;
  const colorHex = PLAYER_COLOR_HEX[playerColor].bg;

  return (
    <div
      data-testid={`prod-track-${resource}`}
      className="tm-prod-box flex items-center justify-between gap-1 rounded px-1 py-0.5"
    >
      <div className="grid min-w-0 flex-1 grid-cols-11 items-center gap-[1px]">
        {slots.map((n) => {
          const isMarker = n === onesSlot;
          const isTensHolder = tensBonus > 0 && n === 10;
          return (
            <div key={n} className="flex items-center justify-center">
              {isMarker ? (
                <span
                  data-testid={`prod-marker-${resource}`}
                  style={{ backgroundColor: colorHex }}
                  className="inline-flex h-4 min-w-[14px] items-center justify-center rounded-[2px] border border-white px-0.5 font-mono text-[8.5px] font-black leading-none text-white shadow-[0_0_6px_rgba(255,255,255,0.5)]"
                  title={`${resource} production: ${production}`}
                >
                  {n}
                </span>
              ) : isTensHolder ? (
                <span
                  className="inline-flex h-4 items-center justify-center rounded-[2px] border border-amber-200 bg-amber-600/90 px-0.5 font-mono text-[7.5px] font-black leading-none text-white shadow"
                  title={`+${tensBonus} production tier`}
                >
                  +{tensBonus}
                </span>
              ) : (
                <span className="font-mono text-[8px] font-semibold text-amber-100/55">{n}</span>
              )}
            </div>
          );
        })}
      </div>

      <span className="shrink-0 rounded bg-black/45 px-1 font-mono text-[10px] font-extrabold text-amber-100">
        {production >= 0 ? `+${production}` : production}
      </span>
    </div>
  );
};

export const PlayerBoardMat: React.FC<{
  view: PlayerView;
  inspectedPlayerId: string;
  canAct?: boolean;
  compact?: boolean;
  onInspectCard?: (card: CardDef) => void;
  onCommand?: (cmd: PlayerCommand) => void;
}> = ({
  view,
  inspectedPlayerId,
  canAct = false,
  compact = false,
  onInspectCard,
  onCommand,
}) => {
  const queryState = viewToQueryState(view);
  const viewer = view.players.find((p) => p.id === view.viewerId);
  const inspected =
    view.players.find((p) => p.id === inspectedPlayerId) ?? viewer ?? view.players[0];

  const corp = inspected.corporationId ? getCardOrThrow(inspected.corporationId) : null;
  const isFirstPlayer = view.players[view.firstPlayerIndex]?.id === inspected.id;
  const colorHex = PLAYER_COLOR_HEX[inspected.color].bg;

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

  return (
    <section
      data-testid="player-board-mat"
      style={{ borderTopColor: colorHex }}
      className="tm-player-board rounded-xl border border-zinc-700/80 border-t-4 p-2 sm:p-2.5"
    >
      {!compact && (
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 border-b border-zinc-700/60 pb-2">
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

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {COMPARTMENT_ORDER.map(({ key, label }) => {
          const stock = inspected.stock[key];
          const prod = inspected.production[key];
          const isEnergy = key === 'energy';

          return (
            <div
              key={key}
              className={`relative flex flex-col gap-1.5 rounded-lg border border-zinc-700/70 bg-zinc-900/65 p-1.5 shadow-inner ${
                isEnergy ? 'z-10' : ''
              }`}
            >
              {/* Compartment Header + Rule Legend / Interactive Conversion */}
              <div className="flex items-center justify-between gap-1">
                <div className="flex min-w-0 items-center gap-1.5">
                  <ResourceBadge resource={key} size={20} />
                  <span className="truncate font-display text-[11px] font-extrabold uppercase tracking-wide text-zinc-200">
                    {label}
                  </span>
                </div>

                {key === 'megacredits' && (
                  <span className="text-[10px] font-mono text-zinc-400">min -5</span>
                )}
                {key === 'steel' && (
                  <span
                    className={`text-[10px] font-mono font-bold ${
                      caps.steelValue > 2 ? 'text-emerald-300' : 'text-zinc-300'
                    }`}
                  >
                    1 = {caps.steelValue} M€
                  </span>
                )}
                {key === 'titanium' && (
                  <span
                    className={`text-[10px] font-mono font-bold ${
                      caps.titaniumValue > 3 ? 'text-emerald-300' : 'text-zinc-300'
                    }`}
                  >
                    1 = {caps.titaniumValue} M€
                  </span>
                )}
                {key === 'plants' &&
                  (canConvertPlants && onCommand ? (
                    <button
                      type="button"
                      onClick={() =>
                        onCommand({ type: 'CONVERT_PLANTS', playerId: inspected.id })
                      }
                      className="rounded border border-emerald-400 bg-emerald-500/25 px-1.5 py-0.5 text-[10px] font-extrabold text-emerald-200 shadow-sm hover:bg-emerald-500/40"
                    >
                      {plantCost} 🌿 → 🌳
                    </button>
                  ) : (
                    <span className="text-[10px] font-semibold text-zinc-400">
                      {plantCost} 🌿 → 🌳
                    </span>
                  ))}
                {key === 'heat' &&
                  (canConvertHeat && onCommand ? (
                    <button
                      type="button"
                      onClick={() =>
                        onCommand({ type: 'CONVERT_HEAT', playerId: inspected.id })
                      }
                      className="rounded border border-orange-400 bg-orange-500/25 px-1.5 py-0.5 text-[10px] font-extrabold text-orange-200 shadow-sm hover:bg-orange-500/40"
                    >
                      8 🔥 → +2°C
                    </button>
                  ) : (
                    <span className="text-[10px] font-semibold text-zinc-400">8 🔥 → +2°C</span>
                  ))}
              </div>

              {/* Numbered Striped Brown Production Track */}
              <ProductionTrack
                resource={key}
                production={prod}
                playerColor={inspected.color}
              />

              {/* Dual-Layer Recessed Metallic Cube Well */}
              <CubeWell amount={stock} resource={key} compact={compact} />

              {/* Iconic Energy -> Heat Bridge Arrow */}
              {isEnergy && (
                <div
                  data-testid="energy-to-heat-arrow"
                  title="End of generation: unspent Energy transfers into Heat"
                  className="pointer-events-none absolute -right-3 top-1/2 z-20 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full border border-amber-200/80 bg-gradient-to-r from-purple-700 via-red-600 to-orange-500 text-[10px] font-black text-white shadow-lg"
                >
                  →
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
};
