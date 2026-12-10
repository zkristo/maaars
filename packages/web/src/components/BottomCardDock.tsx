import React, { useState } from 'react';
import { CardDef, getCardOrThrow } from '@maaars/cards';
import {
  canPlayProjectCard,
  PlayerCommand,
  PlayerView,
} from '@maaars/engine';
import { ChevronDown, ChevronUp, FastForward, SkipForward } from 'lucide-react';
import { viewToQueryState } from '../utils/viewHelpers';
import { CardView } from './CardView';

export const BottomCardDock: React.FC<{
  view: PlayerView;
  inspectedPlayerId: string;
  selectedHandCardId: string | null;
  canAct: boolean;
  onSelectHandCard: (cardId: string | null) => void;
  onInspectCard: (card: CardDef) => void;
  onCommand: (cmd: PlayerCommand) => void;
}> = ({
  view,
  inspectedPlayerId,
  selectedHandCardId,
  canAct,
  onSelectHandCard,
  onInspectCard,
  onCommand,
}) => {
  const [tab, setTab] = useState<'hand' | 'tableau' | 'events'>('hand');
  const [filter, setFilter] = useState<'all' | 'playable' | 'active'>('all');
  const [preferSchematic, setPreferSchematic] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  const queryState = viewToQueryState(view);
  const viewer = view.players.find((p) => p.id === view.viewerId);
  const inspected =
    view.players.find((p) => p.id === inspectedPlayerId) ?? viewer ?? view.players[0];

  const isViewingSelf = viewer?.id === inspected.id;
  const effectiveTab = isViewingSelf ? tab : 'tableau';

  const handIds = view.viewerPrivate?.hand ?? [];
  const tableauIds = inspected.tableau;
  const eventIds = isViewingSelf ? view.viewerPrivate?.playedEvents ?? [] : [];

  const sourceIds =
    effectiveTab === 'hand'
      ? handIds
      : effectiveTab === 'tableau'
        ? tableauIds
        : eventIds;

  const cardsWithMeta = sourceIds
    .map((id) => {
      const card = getCardOrThrow(id);
      const check =
        effectiveTab === 'hand' && viewer
          ? canPlayProjectCard(queryState, viewer.id, card)
          : null;
      return { card, check };
    })
    .filter(({ card, check }) => {
      if (filter === 'playable' && effectiveTab === 'hand') {
        return Boolean(check?.ok);
      }
      if (filter === 'active') {
        return card.type === 'active';
      }
      return true;
    });

  const canEndTurn =
    canAct &&
    !view.pendingPrompt &&
    view.phase === 'ACTION_PHASE' &&
    !view.options.soloMode &&
    view.actionsTakenThisTurn >= 1;

  const canPassGen =
    canAct &&
    !view.pendingPrompt &&
    view.phase === 'ACTION_PHASE' &&
    (view.options.soloMode || view.actionsTakenThisTurn === 0);

  return (
    <section className="shrink-0 rounded-xl border border-zinc-800 bg-zinc-900/95 px-3 py-2 shadow-xl">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {isViewingSelf && (
            <button
              type="button"
              onClick={() => setTab('hand')}
              className={`rounded-md border px-2.5 py-1 text-xs font-bold transition ${
                effectiveTab === 'hand'
                  ? 'border-amber-400 bg-amber-500/15 text-amber-200'
                  : 'border-zinc-700 bg-zinc-800 text-zinc-300'
              }`}
            >
              Hand ({handIds.length})
            </button>
          )}
          <button
            type="button"
            onClick={() => setTab('tableau')}
            className={`rounded-md border px-2.5 py-1 text-xs font-bold transition ${
              effectiveTab === 'tableau'
                ? 'border-amber-400 bg-amber-500/15 text-amber-200'
                : 'border-zinc-700 bg-zinc-800 text-zinc-300'
            }`}
          >
            {isViewingSelf ? 'My Tableau' : `${inspected.name}'s Tableau`} ({tableauIds.length})
          </button>
          {isViewingSelf && (
            <button
              type="button"
              onClick={() => setTab('events')}
              className={`rounded-md border px-2.5 py-1 text-xs font-bold transition ${
                effectiveTab === 'events'
                  ? 'border-amber-400 bg-amber-500/15 text-amber-200'
                  : 'border-zinc-700 bg-zinc-800 text-zinc-300'
              }`}
            >
              Events ({eventIds.length})
            </button>
          )}

          <div className="ml-2 hidden items-center gap-1 sm:flex">
            {(['all', 'playable', 'active'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
                  filter === f
                    ? 'bg-zinc-200 text-zinc-950'
                    : 'bg-zinc-800 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {f}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setPreferSchematic((v) => !v)}
            className="ml-1 rounded border border-zinc-700 bg-zinc-800 px-2 py-0.5 text-[10px] font-semibold text-zinc-300 hover:border-zinc-500"
            title="Toggle between physical card scans and blanked-art schematic Mars frames"
          >
            {preferSchematic ? 'Schematic' : 'Scans'}
          </button>
        </div>

        {/* Turn Controls */}
        <div className="flex items-center gap-1.5">
          {canEndTurn && viewer && (
            <button
              type="button"
              onClick={() => onCommand({ type: 'END_TURN', playerId: viewer.id })}
              className="inline-flex items-center gap-1 rounded-md border border-sky-400/70 bg-sky-600/80 px-2.5 py-1 text-xs font-bold text-white hover:bg-sky-500"
            >
              <SkipForward className="h-3.5 w-3.5" />
              End Turn
            </button>
          )}
          {canPassGen && viewer && (
            <button
              type="button"
              onClick={() => onCommand({ type: 'PASS_GENERATION', playerId: viewer.id })}
              className="inline-flex items-center gap-1 rounded-md border border-amber-500/60 bg-amber-950/70 px-2.5 py-1 text-xs font-bold text-amber-200 hover:border-amber-400"
            >
              <FastForward className="h-3.5 w-3.5" />
              Pass Gen {view.generation}
            </button>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="rounded border border-zinc-700 bg-zinc-800 p-1 text-zinc-300 hover:border-zinc-500"
            title={collapsed ? 'Expand card dock' : 'Collapse card dock'}
          >
            {collapsed ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {!collapsed && (
        <div className="thin-scroll mt-2 flex gap-2.5 overflow-x-auto pb-1">
          {cardsWithMeta.length === 0 ? (
            <div className="flex h-36 w-full items-center justify-center text-xs text-zinc-500">
              No cards match the current view/filter.
            </div>
          ) : (
            cardsWithMeta.map(({ card, check }) => {
              const isHand = effectiveTab === 'hand';
              return (
                <CardView
                  key={card.id}
                  card={card}
                  size="sm"
                  preferSchematic={preferSchematic}
                  effectiveCost={check?.effectiveCost}
                  resourceCount={inspected.cardResources[card.id] ?? 0}
                  actionUsed={
                    !isHand && inspected.usedActionCardIds.includes(card.id)
                  }
                  playerColor={inspected.color}
                  selected={isHand && selectedHandCardId === card.id}
                  lockedReason={check && !check.ok ? check.reason : undefined}
                  onInspect={onInspectCard}
                  onClick={() => {
                    if (isHand) {
                      onSelectHandCard(selectedHandCardId === card.id ? null : card.id);
                    } else {
                      onInspectCard(card);
                    }
                  }}
                />
              );
            })
          )}
        </div>
      )}
    </section>
  );
};
