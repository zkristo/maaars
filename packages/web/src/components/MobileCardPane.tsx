import React, { useState } from 'react';
import { CardDef, getCardOrThrow } from '@maaars/cards';
import {
  canPlayProjectCard,
  PlayerCommand,
  PlayerView,
} from '@maaars/engine';
import {
  buildCardActionCommand,
  canActivateCardAction,
  viewToQueryState,
} from '../utils/viewHelpers';
import { CardView } from './CardView';
import { PlayerBoardMat } from './PlayerBoardMat';

export const MobileCardPane: React.FC<{
  mode: 'hand' | 'tableau';
  view: PlayerView;
  inspectedPlayerId: string;
  selectedHandCardId: string | null;
  canAct: boolean;
  hidePlayerBoard?: boolean;
  scrollContainerRef?: React.RefObject<HTMLDivElement | null>;
  onSelectHandCard: (cardId: string | null) => void;
  onInspectCard: (card: CardDef) => void;
  onCommand: (cmd: PlayerCommand) => void;
}> = ({
  mode,
  view,
  inspectedPlayerId,
  selectedHandCardId,
  canAct,
  hidePlayerBoard = false,
  scrollContainerRef,
  onSelectHandCard,
  onInspectCard,
  onCommand,
}) => {
  const [handFilter, setHandFilter] = useState<'all' | 'playable' | 'active'>('all');
  const [tableauSubTab, setTableauSubTab] = useState<'tableau' | 'events'>('tableau');

  const queryState = viewToQueryState(view);
  const viewer = view.players.find((p) => p.id === view.viewerId);
  const inspected =
    view.players.find((p) => p.id === inspectedPlayerId) ?? viewer ?? view.players[0];

  const isViewingSelf = viewer?.id === inspected.id;
  const effectiveSubTab = mode === 'hand' ? 'hand' : isViewingSelf ? tableauSubTab : 'tableau';

  const handIds = view.viewerPrivate?.hand ?? [];
  const tableauIds = inspected.tableau;
  const eventIds = isViewingSelf ? view.viewerPrivate?.playedEvents ?? [] : [];

  const sourceIds =
    effectiveSubTab === 'hand'
      ? handIds
      : effectiveSubTab === 'tableau'
        ? tableauIds
        : eventIds;

  const cardsWithMeta = sourceIds
    .map((id) => {
      const card = getCardOrThrow(id);
      const check =
        effectiveSubTab === 'hand' && viewer
          ? canPlayProjectCard(queryState, viewer.id, card)
          : null;
      return { card, check };
    })
    .filter(({ card, check }) => {
      if (effectiveSubTab === 'hand') {
        if (handFilter === 'playable') return Boolean(check?.ok);
        if (handFilter === 'active') return card.type === 'active';
      }
      return true;
    });

  const corpCard = inspected.corporationId ? getCardOrThrow(inspected.corporationId) : null;
  const landscapeCards = cardsWithMeta.filter(
    ({ card }) => card.type === 'prelude' || card.type === 'corporation',
  );
  const portraitCards = cardsWithMeta.filter(
    ({ card }) => card.type !== 'prelude' && card.type !== 'corporation',
  );

  const handleUseCardAction = (card: CardDef) => {
    const cmd = buildCardActionCommand(view, card);
    if (cmd) onCommand(cmd);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-zinc-950/60">
      {/* Sticky Filter / Sub-Tab Toolbar */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-900/90 px-2.5 py-2">
        {mode === 'hand' ? (
          <div className="flex items-center gap-1.5">
            {(
              [
                { id: 'all' as const, label: `All (${handIds.length})` },
                { id: 'playable' as const, label: 'Playable' },
                { id: 'active' as const, label: 'Blue' },
              ]
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setHandFilter(f.id)}
                className={`rounded-md border px-2.5 py-1 text-xs font-bold transition ${
                  handFilter === f.id
                    ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                    : 'border-zinc-700 bg-zinc-800 text-zinc-300'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        ) : (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setTableauSubTab('tableau')}
              className={`rounded-md border px-2.5 py-1 text-xs font-bold transition ${
                effectiveSubTab === 'tableau'
                  ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                  : 'border-zinc-700 bg-zinc-800 text-zinc-300'
              }`}
            >
              {isViewingSelf ? 'Played' : inspected.name} ({tableauIds.length})
            </button>
            {isViewingSelf && (
              <button
                type="button"
                onClick={() => setTableauSubTab('events')}
                className={`rounded-md border px-2.5 py-1 text-xs font-bold transition ${
                  effectiveSubTab === 'events'
                    ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                    : 'border-zinc-700 bg-zinc-800 text-zinc-300'
                }`}
              >
                Events ({eventIds.length})
              </button>
            )}
          </div>
        )}
      </div>

      {/* Scrollable Vertical Content */}
      <div
        ref={scrollContainerRef}
        className="thin-scroll flex-1 space-y-3 overflow-y-auto overscroll-contain p-2.5"
      >
        {effectiveSubTab === 'tableau' && (
          <>
            {!hidePlayerBoard && (
              <PlayerBoardMat
                view={view}
                inspectedPlayerId={inspected.id}
                canAct={canAct}
                onInspectCard={onInspectCard}
                onCommand={onCommand}
              />
            )}

            {corpCard && (
              <div className="space-y-1.5">
                <div className="text-[10px] font-bold uppercase tracking-widest text-zinc-400">
                  Corporation
                </div>
                <div className="max-w-[260px]">
                  <CardView
                    card={corpCard}
                    size="md"
                    fluid
                    resourceCount={inspected.cardResources[corpCard.id] ?? 0}
                    actionUsed={inspected.usedActionCardIds.includes(corpCard.id)}
                    canUseAction={isViewingSelf && canActivateCardAction(view, corpCard, canAct)}
                    playerColor={inspected.color}
                    onClick={() => onInspectCard(corpCard)}
                    onInspect={onInspectCard}
                    onUseAction={() => handleUseCardAction(corpCard)}
                  />
                </div>
              </div>
            )}
          </>
        )}

        {landscapeCards.length > 0 && (
          <div className="space-y-1.5">
            {effectiveSubTab === 'tableau' && (
              <div className="text-[10px] font-bold uppercase tracking-widest text-fuchsia-300">
                Preludes ({landscapeCards.length})
              </div>
            )}
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {landscapeCards.map(({ card, check }) => (
                <CardView
                  key={card.id}
                  card={card}
                  size="md"
                  fluid
                  effectiveCost={check?.effectiveCost}
                  resourceCount={inspected.cardResources[card.id] ?? 0}
                  actionUsed={
                    effectiveSubTab !== 'hand' &&
                    inspected.usedActionCardIds.includes(card.id)
                  }
                  canUseAction={
                    effectiveSubTab === 'tableau' &&
                    isViewingSelf &&
                    canActivateCardAction(view, card, canAct)
                  }
                  playerColor={inspected.color}
                  selected={effectiveSubTab === 'hand' && selectedHandCardId === card.id}
                  lockedReason={check && !check.ok ? check.reason : undefined}
                  onInspect={onInspectCard}
                  onUseAction={() => handleUseCardAction(card)}
                  onClick={() => {
                    if (effectiveSubTab === 'hand') {
                      onSelectHandCard(selectedHandCardId === card.id ? null : card.id);
                    } else {
                      onInspectCard(card);
                    }
                  }}
                />
              ))}
            </div>
          </div>
        )}

        {portraitCards.length > 0 ? (
          <div className="space-y-1.5">
            {effectiveSubTab === 'tableau' && (
              <div className="text-[10px] font-bold uppercase tracking-widest text-zinc-400">
                Projects ({portraitCards.length})
              </div>
            )}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
              {portraitCards.map(({ card, check }) => (
                <CardView
                  key={card.id}
                  card={card}
                  size="md"
                  fluid
                  effectiveCost={check?.effectiveCost}
                  resourceCount={inspected.cardResources[card.id] ?? 0}
                  actionUsed={
                    effectiveSubTab !== 'hand' &&
                    inspected.usedActionCardIds.includes(card.id)
                  }
                  canUseAction={
                    effectiveSubTab === 'tableau' &&
                    isViewingSelf &&
                    canActivateCardAction(view, card, canAct)
                  }
                  playerColor={inspected.color}
                  selected={effectiveSubTab === 'hand' && selectedHandCardId === card.id}
                  lockedReason={check && !check.ok ? check.reason : undefined}
                  onInspect={onInspectCard}
                  onUseAction={() => handleUseCardAction(card)}
                  onClick={() => {
                    if (effectiveSubTab === 'hand') {
                      onSelectHandCard(selectedHandCardId === card.id ? null : card.id);
                    } else {
                      onInspectCard(card);
                    }
                  }}
                />
              ))}
            </div>
          </div>
        ) : (
          landscapeCards.length === 0 && (
            <div className="flex h-36 items-center justify-center rounded-xl border border-zinc-800/80 bg-zinc-900/50 text-xs text-zinc-500">
              {effectiveSubTab === 'hand'
                ? 'No cards in hand match this filter.'
                : effectiveSubTab === 'tableau'
                  ? 'No project cards played yet.'
                  : 'No events played yet.'}
            </div>
          )
        )}
      </div>
    </div>
  );
};
