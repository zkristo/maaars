import React, { useState } from 'react';
import { CardDef, getCardOrThrow } from '@maaars/cards';
import { PlayerCommand, PlayerView } from '@maaars/engine';
import { buildCardActionCommand, canActivateCardAction } from '../utils/viewHelpers';
import { CardView } from './CardView';

export const PlayedCardsArea: React.FC<{
  view: PlayerView;
  inspectedPlayerId: string;
  canAct: boolean;
  onInspectCard: (card: CardDef) => void;
  onCommand: (cmd: PlayerCommand) => void;
}> = ({ view, inspectedPlayerId, canAct, onInspectCard, onCommand }) => {
  const [subTab, setSubTab] = useState<'played' | 'events'>('played');

  const viewer = view.players.find((p) => p.id === view.viewerId);
  const inspected =
    view.players.find((p) => p.id === inspectedPlayerId) ?? viewer ?? view.players[0];

  const isViewingSelf = viewer?.id === inspected.id;
  const eventIds = isViewingSelf ? view.viewerPrivate?.playedEvents ?? [] : [];
  const effectiveTab = isViewingSelf && eventIds.length > 0 ? subTab : 'played';

  const corpCard = inspected.corporationId ? getCardOrThrow(inspected.corporationId) : null;
  const tableauCards = inspected.tableau.map(getCardOrThrow);
  const preludeCards = tableauCards.filter((c) => c.type === 'prelude');
  const projectCards = tableauCards.filter((c) => c.type !== 'prelude');
  const eventCards = eventIds.map(getCardOrThrow);

  const displayCards: CardDef[] =
    effectiveTab === 'events'
      ? eventCards
      : [...(corpCard ? [corpCard] : []), ...preludeCards, ...projectCards];

  const handleUseAction = (card: CardDef) => {
    const cmd = buildCardActionCommand(view, card);
    if (cmd) onCommand(cmd);
  };

  return (
    <section
      data-testid="played-cards-area"
      aria-label="Played Cards"
      className="flex min-h-0 flex-1 flex-col border-t border-zinc-800/80 bg-zinc-950/90 px-2 py-1.5"
    >
      <div className="mb-1 flex shrink-0 items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <span className="font-display text-[9.5px] font-bold uppercase tracking-widest text-zinc-400">
            {isViewingSelf ? 'Played' : inspected.name} ({displayCards.length})
          </span>
          {isViewingSelf && eventIds.length > 0 && (
            <button
              type="button"
              onClick={() => setSubTab((t) => (t === 'played' ? 'events' : 'played'))}
              className="rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 text-[9.5px] font-bold text-amber-300 hover:border-amber-400"
            >
              {effectiveTab === 'events'
                ? `Back to Played (${tableauCards.length + (corpCard ? 1 : 0)})`
                : `Events (${eventIds.length})`}
            </button>
          )}
        </div>
        <span className="text-[9.5px] font-medium text-zinc-500">
          Swipe up for Hand
        </span>
      </div>

      <div
        style={{ touchAction: 'pan-x' }}
        className="thin-scroll flex flex-1 items-center gap-2 overflow-x-auto overflow-y-hidden overscroll-x-contain pb-0.5"
      >
        {displayCards.length === 0 ? (
          <div className="flex w-full items-center justify-center py-2 text-[11px] text-zinc-500">
            No cards played yet.
          </div>
        ) : (
          displayCards.map((card) => {
            const actionAllowed =
              effectiveTab === 'played' &&
              isViewingSelf &&
              canActivateCardAction(view, card, canAct);
            return (
              <CardView
                key={card.id}
                card={card}
                size="xs"
                resourceCount={inspected.cardResources[card.id] ?? 0}
                actionUsed={
                  effectiveTab === 'played' && inspected.usedActionCardIds.includes(card.id)
                }
                canUseAction={actionAllowed}
                playerColor={inspected.color}
                onInspect={onInspectCard}
                onUseAction={() => handleUseAction(card)}
                onClick={() => onInspectCard(card)}
              />
            );
          })
        )}
      </div>
    </section>
  );
};
