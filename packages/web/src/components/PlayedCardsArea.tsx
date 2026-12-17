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

  const renderFaceDownEventBack = (idx: number, totalShown: number) => (
    <div
      key={`event-back-${idx}`}
      style={{ top: idx * PROJECT_PEEK, zIndex: idx + 1, width: PORT_W, height: PORT_H }}
      className="pointer-events-none absolute left-0 overflow-hidden rounded-[9px] border border-red-900/90 bg-gradient-to-br from-[#3d110d] via-[#220a09] to-[#120708] shadow-lg"
    >
      <div className="flex h-full w-full flex-col items-center justify-between p-1.5">
        <div className="flex w-full items-center justify-between border-b border-red-400/25 pb-0.5 text-[7px] font-display font-black tracking-widest text-amber-200/80">
          <span>EVENT</span>
          <span className="h-1.5 w-1.5 rounded-full bg-red-500/85" />
        </div>
        {idx === totalShown - 1 && (
          <>
            <div className="relative flex h-11 w-11 items-center justify-center rounded-full border border-amber-400/35 bg-gradient-to-br from-orange-600/80 via-red-800/85 to-zinc-950 shadow-inner">
              <div className="h-7 w-7 rounded-full border border-amber-200/35 bg-gradient-to-tr from-red-950/60 to-amber-500/30" />
            </div>
            <div className="text-[8px] font-display font-bold uppercase tracking-wider text-red-200/75">
              Face Down
            </div>
          </>
        )}
      </div>
    </div>
  );

  const renderGroupStack = (group: PlayedCardGroup) => {
    const isEvents = group.id === 'events';
    const totalCount = isEvents
      ? group.faceDownCount ?? group.cards.length
      : group.cards.length;
    const width = group.landscape ? LAND_W : PORT_W;
    const height = group.landscape ? LAND_H : PORT_H;
    const peek = group.landscape ? PRELUDE_PEEK : PROJECT_PEEK;
    const visibleCards: CardDef[] = isEvents ? [] : group.cards.slice(-MAX_STACK_PREVIEW);
    const visibleBackCount = isEvents ? Math.min(totalCount, MAX_STACK_PREVIEW) : 0;
    const hiddenCount = isEvents
      ? totalCount - visibleBackCount
      : totalCount - visibleCards.length;
    const allowActionMarkers = group.id === 'corp' || group.id === 'tap';
    const canInspectGroup = !isEvents || isViewingSelf;

    const stackContent = (
      <>
        <div
          className={`flex w-full items-center justify-between gap-1 px-0.5 text-[9px] font-display font-bold uppercase tracking-wider text-zinc-400 ${
            canInspectGroup ? 'group-hover:text-amber-300' : ''
          }`}
        >
          <span className="truncate">{GROUP_SHORT_LABELS[group.id]}</span>
          <span
            className={`font-mono text-[9px] text-zinc-500 ${
              canInspectGroup ? 'group-hover:text-amber-300' : ''
            }`}
          >
            {totalCount}
          </span>
        </div>

        <div
          data-testid={isEvents ? 'played-events-back-pile' : undefined}
          style={{
            width,
            height:
              (Math.max(1, isEvents ? visibleBackCount : visibleCards.length) - 1) * peek + height,
          }}
          className="relative shrink-0"
        >
          {isEvents
            ? Array.from({ length: visibleBackCount }).map((_, i) =>
                renderFaceDownEventBack(i, visibleBackCount),
              )
            : visibleCards.map((card, i) => (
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
      </>
    );

    if (!canInspectGroup) {
      return (
        <div
          key={group.id}
          data-testid={`played-group-${group.id}`}
          aria-label={`Events (${totalCount}, face down)`}
          className="flex shrink-0 cursor-default flex-col items-start gap-1 text-left opacity-95"
        >
          {stackContent}
        </div>
      );
    }

    return (
      <button
        key={group.id}
        type="button"
        data-testid={`played-group-${group.id}`}
        aria-label={`Open ${group.label} (${totalCount})`}
        onClick={() =>
          setExpandedPlayedGroup({ playerId: inspected.id, groupId: group.id })
        }
        className="group flex shrink-0 flex-col items-start gap-1 text-left focus:outline-none"
      >
        {stackContent}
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
