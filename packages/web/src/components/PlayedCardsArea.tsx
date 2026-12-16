import React from 'react';
import { CardDef } from '@maaars/cards';
import { PlayerView } from '@maaars/engine';
import { useTabletopUiStore } from '../store/useTabletopUiStore';
import { getPlayedCardGroups, PlayedCardGroup } from '../utils/viewHelpers';
import { CardView } from './CardView';

const LAND_W = 126;
const LAND_H = 90;
const PRELUDE_PEEK = 19;

const PORT_W = 90;
const PORT_H = 126;
const PROJECT_PEEK = 27;
const MAX_STACK_PREVIEW = 6;

const GROUP_SHORT_LABELS: Record<PlayedCardGroup['id'], string> = {
  corp: 'Corp',
  tap: 'Tap',
  trigger: 'Triggers',
  continuous: 'Effects',
  automated: 'Green',
  events: 'Events',
};

export const PlayedCardsArea: React.FC<{
  view: PlayerView;
  inspectedPlayerId: string;
  dimmed?: boolean;
}> = ({ view, inspectedPlayerId, dimmed = false }) => {
  const setExpandedPlayedGroup = useTabletopUiStore((s) => s.setExpandedPlayedGroup);

  const viewer = view.players.find((p) => p.id === view.viewerId);
  const inspected =
    view.players.find((p) => p.id === inspectedPlayerId) ?? viewer ?? view.players[0];

  const isViewingSelf = viewer?.id === inspected.id;
  const groups = getPlayedCardGroups(view, inspected, isViewingSelf);

  const renderGroupStack = (group: PlayedCardGroup) => {
    const width = group.landscape ? LAND_W : PORT_W;
    const height = group.landscape ? LAND_H : PORT_H;
    const peek = group.landscape ? PRELUDE_PEEK : PROJECT_PEEK;
    const visibleCards: CardDef[] = group.cards.slice(-MAX_STACK_PREVIEW);
    const hiddenCount = group.cards.length - visibleCards.length;
    const allowActionMarkers = group.id === 'corp' || group.id === 'tap';

    return (
      <button
        key={group.id}
        type="button"
        data-testid={`played-group-${group.id}`}
        aria-label={`Open ${group.label} (${group.cards.length})`}
        onClick={() =>
          setExpandedPlayedGroup({ playerId: inspected.id, groupId: group.id })
        }
        className="group flex shrink-0 flex-col items-start gap-1 text-left focus:outline-none"
      >
        <div className="flex w-full items-center justify-between gap-1 px-0.5 text-[9px] font-display font-bold uppercase tracking-wider text-zinc-400 group-hover:text-amber-300">
          <span className="truncate">{GROUP_SHORT_LABELS[group.id]}</span>
          <span className="font-mono text-[9px] text-zinc-500 group-hover:text-amber-300">
            {group.cards.length}
          </span>
        </div>

        <div
          style={{
            width,
            height: (visibleCards.length - 1) * peek + height,
          }}
          className="relative shrink-0"
        >
          {visibleCards.map((card, i) => (
            <div
              key={card.id}
              data-played-card-id={card.id}
              style={{ top: i * peek, zIndex: i + 1 }}
              className="pointer-events-none absolute left-0"
            >
              <CardView
                card={card}
                size="stack"
                stacked
                coveredBelow={i < visibleCards.length - 1}
                resourceCount={inspected.cardResources[card.id] ?? 0}
                actionUsed={
                  allowActionMarkers && inspected.usedActionCardIds.includes(card.id)
                }
                playerColor={inspected.color}
              />
            </div>
          ))}

          {hiddenCount > 0 && (
            <span className="pointer-events-none absolute right-1 top-1 z-20 rounded bg-zinc-950/90 px-1 py-0.5 font-mono text-[9px] font-bold text-amber-300 shadow">
              +{hiddenCount}
            </span>
          )}
        </div>
      </button>
    );
  };

  return (
    <section
      data-testid="played-cards-area"
      aria-label="Played Cards"
      className="relative flex min-h-0 flex-1 flex-col bg-zinc-950 px-1.5 py-1.5"
    >
      <div
        style={{ touchAction: 'pan-x' }}
        className="thin-scroll flex items-start gap-2.5 overflow-x-auto overflow-y-hidden overscroll-x-contain pb-1"
      >
        {groups.map(renderGroupStack)}
      </div>

      {dimmed && (
        <div
          data-testid="played-cards-dim-scrim"
          className="pointer-events-none absolute inset-0 z-20 bg-black/55"
        />
      )}
    </section>
  );
};
