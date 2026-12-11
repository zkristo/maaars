import React, { useState } from 'react';
import { CardDef, getCardOrThrow, Resource, Tag } from '@maaars/cards';
import { countAllTagTypesInPlay, PlayerCommand, PlayerView } from '@maaars/engine';
import { ChevronDown, ChevronUp, FastForward, Home, ScrollText, SkipForward, Users } from 'lucide-react';
import { viewToQueryState } from '../utils/viewHelpers';
import { PlayerBoardMat } from './PlayerBoardMat';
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
  canAct?: boolean;
  onCommand?: (cmd: PlayerCommand) => void;
  onSelectInspected: (playerId: string) => void;
  onSwitchPassAndPlaySeat?: (playerId: string) => void;
  onInspectCard: (card: CardDef) => void;
  onToggleLog: () => void;
  onLeaveToMenu: () => void;
}> = ({
  view,
  inspectedPlayerId,
  isPassAndPlay,
  canAct = false,
  onCommand,
  onSelectInspected,
  onSwitchPassAndPlaySeat,
  onInspectCard,
  onToggleLog,
  onLeaveToMenu,
}) => {
  const [matOpen, setMatOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : false,
  );
  const queryState = viewToQueryState(view);
  const viewer = view.players.find((p) => p.id === view.viewerId);
  const inspected =
    view.players.find((p) => p.id === inspectedPlayerId) ??
    viewer ??
    view.players[0];
  const activePlayer = view.players[view.activePlayerIndex];
  const corp = inspected.corporationId ? getCardOrThrow(inspected.corporationId) : null;
  const tagCounts = countAllTagTypesInPlay(queryState, inspected.id);
  const visibleTags = DISPLAY_TAGS.filter((t) => tagCounts[t] > 0);

  const canEndTurn =
    canAct &&
    Boolean(onCommand) &&
    Boolean(viewer) &&
    !view.pendingPrompt &&
    view.phase === 'ACTION_PHASE' &&
    !view.options.soloMode &&
    view.actionsTakenThisTurn >= 1;

  const canPassGen =
    canAct &&
    Boolean(onCommand) &&
    Boolean(viewer) &&
    !view.pendingPrompt &&
    view.phase === 'ACTION_PHASE' &&
    (view.options.soloMode || view.actionsTakenThisTurn === 0);

  return (
    <header className="shrink-0 border-b border-zinc-800 bg-zinc-900/95 px-2.5 py-1.5 shadow-lg lg:px-3 lg:py-2">
      <div className="flex flex-wrap items-center justify-between gap-1.5 lg:gap-2">
        {/* Left: Corp plaque, TR, Gen/Action */}
        <div className="order-1 flex min-w-0 items-center gap-1.5 lg:gap-2">
          {corp ? (
            <button
              type="button"
              onClick={() => onInspectCard(corp)}
              className="max-w-[120px] truncate rounded border border-amber-500/60 bg-gradient-to-r from-amber-950/70 to-zinc-800 px-2 py-0.5 font-display text-[11px] font-extrabold uppercase tracking-wider text-amber-200 hover:border-amber-300 sm:max-w-none lg:px-2.5 lg:py-1 lg:text-xs"
              title="Click to inspect Corporation"
            >
              {corp.name}
            </button>
          ) : (
            <span className="rounded border border-zinc-700 bg-zinc-800 px-2 py-0.5 font-display text-[11px] font-bold text-zinc-400 lg:px-2.5 lg:py-1 lg:text-xs">
              Setup
            </span>
          )}

          <span className="inline-flex shrink-0 items-center gap-1 rounded border border-orange-300/60 bg-gradient-to-b from-orange-600 to-red-800 px-1.5 py-0.5 font-display text-[11px] font-black text-white shadow lg:px-2 lg:text-xs">
            TR {inspected.tr}
          </span>

          <span className="shrink-0 rounded-full border border-zinc-700 bg-zinc-800 px-2 py-0.5 font-display text-[10px] font-bold text-zinc-200 lg:px-2.5 lg:text-[11px]">
            G{view.generation}
            {view.options.soloMode ? `/${view.soloMaxGenerations}` : ''} ·{' '}
            {view.phase === 'ACTION_PHASE' && !view.options.soloMode
              ? `${Math.min(2, view.actionsTakenThisTurn + 1)}/2`
              : view.phase.replace(/_/g, ' ')}
          </span>
        </div>

        {/* Right: Pass & Play + Log + Menu */}
        <div className="order-2 flex shrink-0 items-center gap-1.5 lg:order-3">
          {isPassAndPlay && onSwitchPassAndPlaySeat && (
            <button
              type="button"
              onClick={() => onSwitchPassAndPlaySeat(activePlayer.id)}
              className="inline-flex items-center gap-1 rounded border border-sky-500/40 bg-sky-950/60 px-2 py-1 text-[11px] font-semibold text-sky-200 hover:border-sky-400 lg:py-0.5"
              title="Switch Pass & Play active seat view"
            >
              <Users className="h-3 w-3" />
              <span className="max-w-[70px] truncate">
                {view.players.find((p) => p.id === view.viewerId)?.name}
              </span>
            </button>
          )}

          <button
            type="button"
            data-testid="toggle-physical-mat"
            onClick={() => setMatOpen((v) => !v)}
            className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-xs font-semibold transition lg:py-0.5 ${
              matOpen
                ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                : 'border-zinc-700 bg-zinc-800 text-zinc-200 hover:border-amber-400'
            }`}
            title={matOpen ? 'Collapse physical Player Board' : 'Expand physical Player Board'}
          >
            <span>Mat</span>
            {matOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>

          <button
            type="button"
            onClick={onToggleLog}
            aria-label="Mission Log"
            className="inline-flex items-center gap-1 rounded border border-zinc-700 bg-zinc-800 px-2 py-1 text-xs font-semibold text-zinc-200 hover:border-amber-400 lg:py-0.5"
          >
            <ScrollText className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Log</span>
          </button>
          <button
            type="button"
            onClick={onLeaveToMenu}
            aria-label="Leave to menu"
            className="inline-flex items-center gap-1 rounded border border-zinc-700 bg-zinc-800 px-2 py-1 text-xs font-semibold text-zinc-200 hover:border-red-400 lg:py-0.5"
          >
            <Home className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Menu</span>
          </button>
        </div>

        {/* Mobile Global Params + Horizontal Player Strip + Mobile Quick End/Pass */}
        <div className="order-3 flex w-full items-center justify-between gap-2 lg:order-2 lg:w-auto lg:flex-1 lg:justify-end">
          <div className="thin-scroll flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto py-0.5 lg:flex-none lg:overflow-visible">
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded border border-zinc-700/80 bg-zinc-950/80 px-2 py-0.5 font-mono text-[10.5px] font-bold text-zinc-200 lg:hidden">
              <span className="text-orange-300">🌡{view.globals.temperature}°</span>
              <span className="text-emerald-300">🫧{view.globals.oxygen}%</span>
              <span className="text-sky-300">🌊{view.globals.oceansPlaced}/9</span>
            </span>

            {view.players.map((p, idx) => {
              const isActive = idx === view.activePlayerIndex && view.phase !== 'GAME_OVER';
              const isInspected = p.id === inspected.id;
              const cHex = PLAYER_COLOR_HEX[p.color];
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onSelectInspected(p.id)}
                  className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold transition lg:gap-1.5 lg:px-2.5 lg:text-xs ${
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
                  {p.isBot && <span className="text-[9px] text-zinc-400 lg:text-[10px]">BOT</span>}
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
          </div>

          {/* Mobile Quick Turn / Pass Buttons */}
          {(canEndTurn || canPassGen) && viewer && onCommand && (
            <div className="flex shrink-0 items-center gap-1 lg:hidden">
              {canEndTurn && (
                <button
                  type="button"
                  onClick={() => onCommand({ type: 'END_TURN', playerId: viewer.id })}
                  className="inline-flex items-center gap-1 rounded-md border border-sky-400/70 bg-sky-600 px-2 py-1 text-[11px] font-bold text-white"
                >
                  <SkipForward className="h-3 w-3" />
                  End
                </button>
              )}
              {canPassGen && (
                <button
                  type="button"
                  onClick={() => onCommand({ type: 'PASS_GENERATION', playerId: viewer.id })}
                  className="inline-flex items-center gap-1 rounded-md border border-amber-500/60 bg-amber-950/90 px-2 py-1 text-[11px] font-bold text-amber-200"
                >
                  <FastForward className="h-3 w-3" />
                  Pass
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Physical-style Resource Tracks / Collapsible Dual-Layer Mat + Tag Summary */}
      {matOpen ? (
        <div className="mt-1.5 space-y-1.5">
          <PlayerBoardMat
            view={view}
            inspectedPlayerId={inspected.id}
            canAct={canAct}
            compact
            onInspectCard={onInspectCard}
            onCommand={onCommand}
          />
          {visibleTags.length > 0 && (
            <div className="thin-scroll flex items-center gap-1.5 overflow-x-auto rounded-md border border-zinc-700/80 bg-zinc-950/75 px-2 py-1">
              {visibleTags.map((t) => (
                <span
                  key={t}
                  className="inline-flex shrink-0 items-center gap-0.5 text-[10px] font-bold text-zinc-200"
                >
                  <TagBadge tag={t} size={13} />
                  <span>{tagCounts[t]}</span>
                </span>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="mt-1.5 grid grid-cols-6 gap-1 lg:mt-2 lg:grid-cols-7 lg:gap-1.5">
          {RESOURCES.map(({ key, label }) => {
            const stock = inspected.stock[key];
            const prod = inspected.production[key];
            return (
              <button
                key={key}
                type="button"
                onClick={() => setMatOpen(true)}
                title={`${label}: ${stock} (${prod >= 0 ? `+${prod}` : prod} prod) — Tap to expand physical Player Mat`}
                className="flex cursor-pointer flex-col items-center justify-center gap-0.5 rounded-md border border-zinc-700/80 bg-zinc-950/75 px-1 py-1 text-left transition hover:border-amber-400/60 sm:flex-row sm:justify-between sm:px-2"
              >
                <div className="flex items-center gap-1 sm:gap-1.5">
                  <ResourceBadge resource={key} size={15} />
                  <div>
                    <div className="hidden text-[9px] font-bold uppercase tracking-wider text-zinc-400 sm:block">
                      {label}
                    </div>
                    <div className="font-display text-xs font-black leading-none text-zinc-100 sm:text-sm">
                      {stock}
                    </div>
                  </div>
                </div>
                <span
                  className="tm-prod-box rounded px-1 py-0 font-mono text-[9.5px] font-bold text-white sm:px-1.5 sm:py-0.5 sm:text-[11px]"
                >
                  {prod >= 0 ? `+${prod}` : prod}
                </span>
              </button>
            );
          })}

          {/* Tag Counts Pill Box (hidden on mobile when empty so Gen 1 stays compact) */}
          <div
            className={`rounded-md border border-zinc-700/80 bg-zinc-950/75 px-2 py-1 ${
              visibleTags.length > 0
                ? 'thin-scroll col-span-6 flex items-center gap-1.5 overflow-x-auto lg:col-span-1 lg:flex-wrap lg:overflow-visible'
                : 'hidden lg:col-span-1 lg:flex lg:flex-wrap lg:items-center lg:gap-1'
            }`}
          >
            {visibleTags.length === 0 ? (
              <span className="text-[10px] text-zinc-500">No tags yet</span>
            ) : (
              visibleTags.map((t) => (
                <span
                  key={t}
                  className="inline-flex shrink-0 items-center gap-0.5 text-[10px] font-bold text-zinc-200"
                >
                  <TagBadge tag={t} size={13} />
                  <span>{tagCounts[t]}</span>
                </span>
              ))
            )}
          </div>
        </div>
      )}
    </header>
  );
};
