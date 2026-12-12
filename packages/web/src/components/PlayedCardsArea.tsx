import React from 'react';
import { CardDef, getCardOrThrow } from '@maaars/cards';
import { PlayerCommand, PlayerView } from '@maaars/engine';
import { buildCardActionCommand, canActivateCardAction } from '../utils/viewHelpers';
import { CardView } from './CardView';

const LAND_W = 126;
const LAND_H = 90;
const PRELUDE_PEEK = 19;

const PORT_W = 90;
const PORT_H = 126;
const PROJECT_PEEK = 27;
const MAX_PER_STACK = 4;

function chunkCards(cards: CardDef[], size: number): CardDef[][] {
  const chunks: CardDef[][] = [];
  for (let i = 0; i < cards.length; i += size) {
    chunks.push(cards.slice(i, i + size));
  }
  return chunks;
}

export const PlayedCardsArea: React.FC<{
  view: PlayerView;
  inspectedPlayerId: string;
  canAct: boolean;
  onInspectCard: (card: CardDef) => void;
  onCommand: (cmd: PlayerCommand) => void;
}> = ({ view, inspectedPlayerId, canAct, onInspectCard, onCommand }) => {
  const viewer = view.players.find((p) => p.id === view.viewerId);
  const inspected =
    view.players.find((p) => p.id === inspectedPlayerId) ?? viewer ?? view.players[0];

  const isViewingSelf = viewer?.id === inspected.id;
  const eventIds = isViewingSelf ? view.viewerPrivate?.playedEvents ?? [] : [];

  const corpCard = inspected.corporationId ? getCardOrThrow(inspected.corporationId) : null;
  const tableauCards = inspected.tableau.map(getCardOrThrow);
  const preludeCards = tableauCards.filter((c) => c.type === 'prelude');
  const projectCards = tableauCards.filter((c) => c.type !== 'prelude');
  const eventCards = eventIds.map(getCardOrThrow);

  const leftColumnCards: CardDef[] = [
    ...preludeCards,
    ...(corpCard ? [corpCard] : []),
  ];

  const activeProjects = projectCards.filter((c) => c.type === 'active');
  const otherProjects = projectCards.filter((c) => c.type !== 'active');
  const projectColumns = [
    ...chunkCards(activeProjects, MAX_PER_STACK),
    ...chunkCards(otherProjects, MAX_PER_STACK),
  ];
  const eventColumns = chunkCards(eventCards, MAX_PER_STACK);

  const handleUseAction = (card: CardDef) => {
    const cmd = buildCardActionCommand(view, card);
    if (cmd) onCommand(cmd);
  };

  const renderStackedColumn = (
    col: CardDef[],
    key: string,
    width: number,
    height: number,
    peek: number,
    allowActions: boolean,
    testId?: string,
  ) => (
    <div
      key={key}
      data-testid={testId}
      style={{
        width,
        height: (col.length - 1) * peek + height,
      }}
      className="relative shrink-0"
    >
      {col.map((card, i) => {
        const actionAllowed =
          allowActions && isViewingSelf && canActivateCardAction(view, card, canAct);
        return (
          <div
            key={card.id}
            data-played-card-id={card.id}
            style={{ top: i * peek, zIndex: i + 1 }}
            className="absolute left-0"
          >
            <CardView
              card={card}
              size="stack"
              stacked
              coveredBelow={i < col.length - 1}
              resourceCount={inspected.cardResources[card.id] ?? 0}
              actionUsed={allowActions && inspected.usedActionCardIds.includes(card.id)}
              canUseAction={actionAllowed}
              playerColor={inspected.color}
              onUseAction={() => handleUseAction(card)}
              onClick={() => onInspectCard(card)}
            />
          </div>
        );
      })}
    </div>
  );

  return (
    <section
      data-testid="played-cards-area"
      aria-label="Played Cards"
      className="flex min-h-0 flex-1 flex-col bg-zinc-950 px-1.5 py-1.5"
    >
      <div
        style={{ touchAction: 'pan-x' }}
        className="thin-scroll flex items-start gap-2 overflow-x-auto overflow-y-hidden overscroll-x-contain pb-1"
      >
        {leftColumnCards.length > 0 &&
          renderStackedColumn(
            leftColumnCards,
            'corp-col',
            LAND_W,
            LAND_H,
            PRELUDE_PEEK,
            true,
            'played-corp-column',
          )}

        {projectColumns.length > 0 && (
          <div data-testid="played-projects-columns" className="flex shrink-0 items-start gap-2">
            {projectColumns.map((col, colIdx) =>
              renderStackedColumn(col, `proj-col-${colIdx}`, PORT_W, PORT_H, PROJECT_PEEK, true),
            )}
          </div>
        )}

        {eventColumns.length > 0 && (
          <div data-testid="played-events-columns" className="flex shrink-0 items-start gap-2">
            {eventColumns.map((col, colIdx) =>
              renderStackedColumn(col, `event-col-${colIdx}`, PORT_W, PORT_H, PROJECT_PEEK, false),
            )}
          </div>
        )}
      </div>
    </section>
  );
};
