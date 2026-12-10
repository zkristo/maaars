import React from 'react';
import { CardDef, getCardOrThrow, Resource, Tag } from '@maaars/cards';
import { countAllTagTypesInPlay, PlayerView } from '@maaars/engine';
import { Home, ScrollText, Users } from 'lucide-react';
import { viewToQueryState } from '../utils/viewHelpers';
import { PLAYER_COLOR_HEX, ResourceBadge, TagBadge } from './ResourceIcons';

const RESOURCES: Array<{ key: Resource; label: string }> = [
  { key: 'megacredits', label: 'M€' },
  { key: 'steel', label: 'Steel' },
  { key: 'titanium', label: 'Titan' },
  { key: 'plants', label: 'Plants' },
  { key: 'energy', label: 'Energy' },
  { key: 'heat', label: 'Heat' },
];

const DISPLAY_TAGS: Tag[] = [
  'building',
  'space',
  'science',
  'power',
  'earth',
  'jovian',
  'plant',
  'microbe',
  'animal',
  'city',
  'wild',
];

export const TopPlayerMat: React.FC<{
  view: PlayerView;
  inspectedPlayerId: string;
  isPassAndPlay: boolean;
  onSelectInspected: (playerId: string) => void;
  onSwitchPassAndPlaySeat?: (playerId: string) => void;
  onInspectCard: (card: CardDef) => void;
  onToggleLog: () => void;
  onLeaveToMenu: () => void;
}> = ({
  view,
  inspectedPlayerId,
  isPassAndPlay,
  onSelectInspected,
  onSwitchPassAndPlaySeat,
  onInspectCard,
  onToggleLog,
  onLeaveToMenu,
}) => {
  const queryState = viewToQueryState(view);
  const inspected =
    view.players.find((p) => p.id === inspectedPlayerId) ??
    view.players.find((p) => p.id === view.viewerId) ??
    view.players[0];
  const activePlayer = view.players[view.activePlayerIndex];
  const corp = inspected.corporationId ? getCardOrThrow(inspected.corporationId) : null;
  const tagCounts = countAllTagTypesInPlay(queryState, inspected.id);

  return (
    <header className="shrink-0 border-b border-zinc-800 bg-zinc-900/95 px-3 py-2 shadow-lg">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {/* Left: Corp plaque, TR, Gen/Action */}
        <div className="flex items-center gap-2">
          {corp ? (
            <button
              type="button"
              onClick={() => onInspectCard(corp)}
              className="rounded border border-amber-500/60 bg-gradient-to-r from-amber-950/70 to-zinc-800 px-2.5 py-1 font-display text-xs font-extrabold uppercase tracking-wider text-amber-200 hover:border-amber-300"
              title="Click to inspect Corporation"
            >
              {corp.name}
            </button>
          ) : (
            <span className="rounded border border-zinc-700 bg-zinc-800 px-2.5 py-1 font-display text-xs font-bold text-zinc-400">
              Setup
            </span>
          )}

          <span className="inline-flex items-center gap-1 rounded border border-orange-300/60 bg-gradient-to-b from-orange-600 to-red-800 px-2 py-0.5 font-display text-xs font-black text-white shadow">
            TR {inspected.tr}
          </span>

          <span className="rounded-full border border-zinc-700 bg-zinc-800 px-2.5 py-0.5 font-display text-[11px] font-bold text-zinc-200">
            GEN {view.generation}
            {view.options.soloMode ? ` / ${view.soloMaxGenerations}` : ''} ·{' '}
            {view.phase === 'ACTION_PHASE' && !view.options.soloMode
              ? `ACT ${Math.min(2, view.actionsTakenThisTurn + 1)}/2`
              : view.phase.replace(/_/g, ' ')}
          </span>
        </div>

        {/* Center/Right: Turn-Order Player Tabs & Controls */}
        <div className="flex flex-wrap items-center gap-1.5">
          {view.players.map((p, idx) => {
            const isActive = idx === view.activePlayerIndex && view.phase !== 'GAME_OVER';
            const isInspected = p.id === inspected.id;
            const cHex = PLAYER_COLOR_HEX[p.color];
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => onSelectInspected(p.id)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-bold transition ${
                  isInspected
                    ? 'border-amber-400 bg-amber-500/15 text-amber-100'
                    : 'border-zinc-700 bg-zinc-800/80 text-zinc-300 hover:border-zinc-500'
                }`}
                title={`Inspect ${p.name} (TR ${p.tr})`}
              >
                <span
                  className={`h-2.5 w-2.5 rounded-[2px] border border-white/70 ${
                    isActive ? 'animate-pulse ring-2 ring-amber-400' : ''
                  }`}
                  style={{ backgroundColor: cHex.bg }}
                />
                <span>{p.name}</span>
                {p.isBot && <span className="text-[10px] text-zinc-400">BOT</span>}
                {p.passedThisGen && (
                  <span className="rounded bg-zinc-700 px-1 text-[9px] text-zinc-300">PASS</span>
                )}
                {idx === view.firstPlayerIndex && (
                  <span className="text-[10px] text-amber-400" title="First Player">
                    ★
                  </span>
                )}
                <span className="font-mono text-[10px] text-zinc-400">({p.tr})</span>
              </button>
            );
          })}

          {isPassAndPlay && onSwitchPassAndPlaySeat && (
            <button
              type="button"
              onClick={() => onSwitchPassAndPlaySeat(activePlayer.id)}
              className="inline-flex items-center gap-1 rounded border border-sky-500/40 bg-sky-950/60 px-2 py-0.5 text-[11px] font-semibold text-sky-200 hover:border-sky-400"
              title="Switch Pass & Play active seat view"
            >
              <Users className="h-3 w-3" />
              Seat: {view.players.find((p) => p.id === view.viewerId)?.name}
            </button>
          )}

          <button
            type="button"
            onClick={onToggleLog}
            className="inline-flex items-center gap-1 rounded border border-zinc-700 bg-zinc-800 px-2 py-0.5 text-xs font-semibold text-zinc-200 hover:border-amber-400"
          >
            <ScrollText className="h-3.5 w-3.5" />
            Log
          </button>
          <button
            type="button"
            onClick={onLeaveToMenu}
            className="inline-flex items-center gap-1 rounded border border-zinc-700 bg-zinc-800 px-2 py-0.5 text-xs font-semibold text-zinc-200 hover:border-red-400"
          >
            <Home className="h-3.5 w-3.5" />
            Menu
          </button>
        </div>
      </div>

      {/* Physical-style Resource Tracks + Tag Summary */}
      <div className="mt-2 grid grid-cols-3 gap-1.5 sm:grid-cols-6 lg:grid-cols-7">
        {RESOURCES.map(({ key, label }) => {
          const stock = inspected.stock[key];
          const prod = inspected.production[key];
          return (
            <div
              key={key}
              className="flex items-center justify-between rounded-md border border-zinc-700/80 bg-zinc-950/75 px-2 py-1"
            >
              <div className="flex items-center gap-1.5">
                <ResourceBadge resource={key} size={18} />
                <div>
                  <div className="text-[9px] font-bold uppercase tracking-wider text-zinc-400">
                    {label}
                  </div>
                  <div className="font-display text-sm font-black leading-none text-zinc-100">
                    {stock}
                  </div>
                </div>
              </div>
              <span
                className="tm-prod-box rounded px-1.5 py-0.5 font-mono text-[11px] font-bold text-white"
                title={`${label} production: ${prod}`}
              >
                {prod >= 0 ? `+${prod}` : prod}
              </span>
            </div>
          );
        })}

        {/* Tag Counts Pill Box */}
        <div className="col-span-3 flex flex-wrap items-center gap-1 rounded-md border border-zinc-700/80 bg-zinc-950/75 px-2 py-1 sm:col-span-6 lg:col-span-1">
          {DISPLAY_TAGS.filter((t) => tagCounts[t] > 0).length === 0 ? (
            <span className="text-[10px] text-zinc-500">No tags yet</span>
          ) : (
            DISPLAY_TAGS.filter((t) => tagCounts[t] > 0).map((t) => (
              <span key={t} className="inline-flex items-center gap-0.5 text-[10px] font-bold text-zinc-200">
                <TagBadge tag={t} size={13} />
                <span>{tagCounts[t]}</span>
              </span>
            ))
          )}
        </div>
      </div>
    </header>
  );
};
