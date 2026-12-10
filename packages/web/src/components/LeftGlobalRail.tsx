import React from 'react';
import { STANDARD_PROJECTS } from '@maaars/cards';
import {
  buildDefaultPayment,
  getEffectiveStandardProjectCost,
  getGreeneryPlantCost,
  getPaymentCapabilities,
  PlayerCommand,
  PlayerView,
} from '@maaars/engine';
import { viewToQueryState } from '../utils/viewHelpers';

export const LeftGlobalRail: React.FC<{
  view: PlayerView;
  canAct: boolean;
  onCommand: (cmd: PlayerCommand) => void;
}> = ({ view, canAct, onCommand }) => {
  const queryState = viewToQueryState(view);
  const viewer = view.players.find((p) => p.id === view.viewerId);
  const plantCost = viewer ? getGreeneryPlantCost(queryState, viewer.id) : 8;

  const tempPct = Math.round(((view.globals.temperature + 30) / 38) * 100);
  const o2Pct = Math.round((view.globals.oxygen / 14) * 100);
  const oceanPct = Math.round((view.globals.oceansPlaced / 9) * 100);

  const canConvertPlants =
    canAct &&
    viewer !== undefined &&
    viewer.stock.plants >= plantCost &&
    view.phase === 'ACTION_PHASE';

  const canConvertHeat =
    canAct &&
    viewer !== undefined &&
    viewer.stock.heat >= 8 &&
    view.globals.temperature < 8 &&
    view.phase === 'ACTION_PHASE';

  return (
    <aside className="thin-scroll flex w-full shrink-0 flex-col gap-2.5 overflow-y-auto rounded-xl border border-zinc-800 bg-zinc-900/90 p-2.5 lg:w-48">
      <div>
        <div className="mb-1.5 text-[10px] font-bold uppercase tracking-widest text-zinc-400">
          Global Parameters
        </div>
        <div className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-950/70 p-2">
          <div>
            <div className="flex justify-between text-xs font-bold">
              <span>🌡 Temp</span>
              <span className="font-mono text-orange-300">{view.globals.temperature}°C</span>
            </div>
            <div className="mt-1 h-2 overflow-hidden rounded-full bg-zinc-800">
              <div
                className="h-full rounded-full bg-gradient-to-r from-sky-500 via-amber-500 to-red-500 transition-all"
                style={{ width: `${tempPct}%` }}
              />
            </div>
            <div className="mt-0.5 flex justify-between text-[9px] text-zinc-500">
              <span>-30°C</span>
              <span>-24/-20 🔥</span>
              <span>0°🌊</span>
              <span>+8°C</span>
            </div>
          </div>

          <div>
            <div className="flex justify-between text-xs font-bold">
              <span>🫧 Oxygen</span>
              <span className="font-mono text-emerald-300">{view.globals.oxygen}%</span>
            </div>
            <div className="mt-1 h-2 overflow-hidden rounded-full bg-zinc-800">
              <div
                className="h-full rounded-full bg-gradient-to-r from-slate-500 via-sky-500 to-emerald-500 transition-all"
                style={{ width: `${o2Pct}%` }}
              />
            </div>
            <div className="mt-0.5 flex justify-between text-[9px] text-zinc-500">
              <span>0%</span>
              <span>8% (+2°C)</span>
              <span>14%</span>
            </div>
          </div>

          <div>
            <div className="flex justify-between text-xs font-bold">
              <span>🌊 Oceans</span>
              <span className="font-mono text-sky-300">{view.globals.oceansPlaced} / 9</span>
            </div>
            <div className="mt-1 h-2 overflow-hidden rounded-full bg-zinc-800">
              <div
                className="h-full rounded-full bg-gradient-to-r from-sky-700 to-cyan-400 transition-all"
                style={{ width: `${oceanPct}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Conversions */}
      <div>
        <div className="mb-1.5 text-[10px] font-bold uppercase tracking-widest text-zinc-400">
          Conversions
        </div>
        <div className="flex flex-col gap-1.5">
          <button
            type="button"
            disabled={!canConvertHeat}
            onClick={() =>
              viewer && onCommand({ type: 'CONVERT_HEAT', playerId: viewer.id })
            }
            className="flex items-center justify-between rounded-md border border-orange-700/60 bg-orange-950/40 px-2 py-1.5 text-xs font-bold text-orange-200 transition hover:border-orange-400 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <span>8 Heat → +2°C</span>
            <span className="font-mono text-[10px]">{viewer?.stock.heat ?? 0}/8</span>
          </button>

          <button
            type="button"
            disabled={!canConvertPlants}
            onClick={() =>
              viewer && onCommand({ type: 'CONVERT_PLANTS', playerId: viewer.id })
            }
            className="flex items-center justify-between rounded-md border border-emerald-700/60 bg-emerald-950/40 px-2 py-1.5 text-xs font-bold text-emerald-200 transition hover:border-emerald-400 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <span>{plantCost} Plants → 🌿</span>
            <span className="font-mono text-[10px]">
              {viewer?.stock.plants ?? 0}/{plantCost}
            </span>
          </button>
        </div>
      </div>

      {/* Standard Projects */}
      <div>
        <div className="mb-1.5 text-[10px] font-bold uppercase tracking-widest text-zinc-400">
          Standard Projects
        </div>
        <div className="flex flex-col gap-1">
          {STANDARD_PROJECTS.filter((sp) => sp.kind === 'standard_project').map((sp) => {
            const effCost = viewer
              ? getEffectiveStandardProjectCost(queryState, viewer.id, sp.id)
              : sp.cost;
            const caps = viewer
              ? getPaymentCapabilities(queryState, viewer.id, { cost: effCost })
              : null;
            const isSellPatents = sp.id === 'sell_patents';
            const legal =
              canAct &&
              viewer !== undefined &&
              view.phase === 'ACTION_PHASE' &&
              (isSellPatents
                ? (view.viewerPrivate?.hand.length ?? 0) > 0
                : (caps?.maxSpendable ?? 0) >= effCost) &&
              !(sp.id === 'aquifer' && view.globals.oceansPlaced >= 9) &&
              !(sp.id === 'asteroid' && view.globals.temperature >= 8);

            return (
              <button
                key={sp.id}
                type="button"
                disabled={!legal}
                onClick={() => {
                  if (!viewer) return;
                  onCommand({
                    type: 'STANDARD_PROJECT',
                    playerId: viewer.id,
                    projectId: sp.id,
                    payment: isSellPatents
                      ? undefined
                      : buildDefaultPayment(queryState, viewer.id, { cost: effCost }),
                  });
                }}
                title={sp.description}
                className="flex items-center justify-between rounded-md border border-zinc-700/80 bg-zinc-950/70 px-2 py-1 text-left text-[11px] font-semibold text-zinc-200 transition hover:border-amber-400 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <span className="truncate">{sp.name}</span>
                <span className="ml-1 shrink-0 font-mono text-[10px] text-amber-300">
                  {isSellPatents ? '+1/🃏' : `${effCost} M€`}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </aside>
  );
};
