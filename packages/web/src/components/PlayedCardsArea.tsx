import React from 'react';
import { CardDef } from '@maaars/cards';
import { PlayerView } from '@maaars/engine';
import { PlayedCardGroupId, useTabletopUiStore } from '../store/useTabletopUiStore';
import { CARD_ON_MAT_CQW } from '../utils/physicalProportions';
import { getPlayedCardGroups, PlayedCardGroup } from '../utils/viewHelpers';
import { CardView } from './CardView';

const MAX_STACK_PREVIEW = 3;

const GROUP_SHORT_LABELS: Record<PlayedCardGroup['id'], string> = {
  corp: 'Corp',
  tap: 'Tap',
  trigger: 'Triggers',
  continuous: 'Effects',
  automated: 'Green',
  events: 'Events',
};

interface StackMetrics {
  width: string;
  height: string;
  peek: string;
  peekCqw: number;
}

function resolveInspectedPlayer(view: PlayerView, inspectedPlayerId: string) {
  const viewer = view.players.find((p) => p.id === view.viewerId);
  const inspected =
    view.players.find((p) => p.id === inspectedPlayerId) ?? viewer ?? view.players[0];
  return {
    inspected,
    isViewingSelf: viewer?.id === inspected.id,
  };
}

function renderFaceDownEventBack(
  idx: number,
  totalShown: number,
  width: string,
  height: string,
  peek: string,
) {
  return (
    <div
      key={`event-back-${idx}`}
      style={{ top: `calc(${idx} * ${peek})`, zIndex: idx + 1, width, height }}
      className="pointer-events-none absolute left-0 overflow-hidden rounded-[9px] border border-red-900/90 bg-gradient-to-br from-[#3d110d] via-[#220a09] to-[#120708] shadow-lg"
    >
      <div className="flex h-full w-full flex-col items-center justify-between p-[6%]">
        <div className="flex w-full items-center justify-between border-b border-red-400/25 pb-0.5 text-[7px] font-display font-black tracking-widest text-amber-200/80">
          <span>EVENT</span>
          <span className="h-1.5 w-1.5 rounded-full bg-red-500/85" />
        </div>
        {idx === totalShown - 1 && (
          <>
            <div className="relative flex aspect-square w-[44%] items-center justify-center rounded-full border border-amber-400/35 bg-gradient-to-br from-orange-600/80 via-red-800/85 to-zinc-950 shadow-inner">
              <div className="h-[64%] w-[64%] rounded-full border border-amber-200/35 bg-gradient-to-tr from-red-950/60 to-amber-500/30" />
            </div>
            <div className="text-[8px] font-display font-bold uppercase tracking-wider text-red-200/75">
              Face Down
            </div>
          </>
        )}
      </div>
    </div>
  );
}

const PlayedGroupStack: React.FC<{
  group: PlayedCardGroup;
  inspected: PlayerView['players'][number];
  isViewingSelf: boolean;
  metrics: StackMetrics;
  fullWidth?: boolean;
  onOpen: (groupId: PlayedCardGroupId) => void;
}> = ({ group, inspected, isViewingSelf, metrics, fullWidth = false, onOpen }) => {
  const isEvents = group.id === 'events';
  const totalCount = isEvents
    ? group.faceDownCount ?? group.cards.length
    : group.cards.length;
  const { width, height, peek, peekCqw } = metrics;
  const visibleCards: CardDef[] = isEvents ? [] : group.cards.slice(-MAX_STACK_PREVIEW);
  const visibleBackCount = isEvents ? Math.min(totalCount, MAX_STACK_PREVIEW) : 0;
  const hiddenCount = isEvents
    ? totalCount - visibleBackCount
    : totalCount - visibleCards.length;
  const allowActionMarkers = group.id === 'corp' || group.id === 'tap';
  const canInspectGroup = !isEvents || isViewingSelf;
  const visibleCount = isEvents ? visibleBackCount : visibleCards.length;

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
          height: `calc(${Math.max(1, visibleCount) - 1} * ${peek} + ${height})`,
        }}
        className="relative shrink-0"
      >
        {isEvents
          ? Array.from({ length: visibleBackCount }).map((_, i) =>
              renderFaceDownEventBack(i, visibleBackCount, width, height, peek),
            )
          : visibleCards.map((card, i) => (
              <div
                key={card.id}
                data-played-card-id={card.id}
                data-stack-w-cqw={
                  group.landscape ? CARD_ON_MAT_CQW.landscapeW : CARD_ON_MAT_CQW.portraitW
                }
                data-stack-peek-cqw={peekCqw}
                style={{ top: `calc(${i} * ${peek})`, width, zIndex: i + 1 }}
                className="pointer-events-none absolute left-0"
              >
                <CardView
                  card={card}
                  size="stack"
                  fluid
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
          <span
            data-testid={`played-group-overflow-${group.id}`}
            className="pointer-events-none absolute right-1 top-1 z-20 rounded bg-zinc-950/90 px-1 py-0.5 font-mono text-[9px] font-bold text-amber-300 shadow"
          >
            +{hiddenCount}
          </span>
        )}
      </div>
    </>
  );

  if (!canInspectGroup) {
    return (
      <div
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
      type="button"
      data-testid={`played-group-${group.id}`}
      aria-label={`Open ${group.label} (${totalCount})`}
      onClick={() => onOpen(group.id)}
      className={`group flex ${fullWidth ? 'w-full' : ''} shrink-0 flex-col items-start gap-1 text-left focus:outline-none`}
    >
      {stackContent}
    </button>
  );
};

/**
 * Renders a player's stacked Corporation + Preludes pile sized for a 100cqw landscape dock.
 */
export const PlayedCorpPreludeStack: React.FC<{
  view: PlayerView;
  inspectedPlayerId: string;
  dimmed?: boolean;
}> = ({ view, inspectedPlayerId, dimmed = false }) => {
  const setExpandedPlayedGroup = useTabletopUiStore((s) => s.setExpandedPlayedGroup);
  const { inspected, isViewingSelf } = resolveInspectedPlayer(view, inspectedPlayerId);
  const corpGroup = getPlayedCardGroups(view, inspected, isViewingSelf).find(
    (g) => g.id === 'corp',
  );

  if (!corpGroup || corpGroup.cards.length === 0) return null;

  return (
    <>
      <PlayedGroupStack
        group={corpGroup}
        inspected={inspected}
        isViewingSelf={isViewingSelf}
        metrics={{ width: '100%', height: '71.43cqw', peek: '15.6cqw', peekCqw: 15.6 }}
        fullWidth
        onOpen={(groupId) => setExpandedPlayedGroup({ playerId: inspected.id, groupId })}
      />
      {dimmed && (
        <div
          data-testid="played-cards-dim-scrim"
          className="pointer-events-none absolute inset-0 z-20 bg-black/65"
        />
      )}
    </>
  );
};

export const PlayedCardsArea: React.FC<{
  view: PlayerView;
  inspectedPlayerId: string;
  excludeGroupIds?: PlayedCardGroupId[];
  dimmed?: boolean;
}> = ({ view, inspectedPlayerId, excludeGroupIds = [], dimmed = false }) => {
  const setExpandedPlayedGroup = useTabletopUiStore((s) => s.setExpandedPlayedGroup);
  const { inspected, isViewingSelf } = resolveInspectedPlayer(view, inspectedPlayerId);
  const groups = getPlayedCardGroups(view, inspected, isViewingSelf).filter(
    (g) => !excludeGroupIds.includes(g.id),
  );

  return (
    <section
      data-testid="played-cards-area"
      aria-label="Played Cards"
      style={{ containerType: 'inline-size' }}
      className="relative flex min-h-0 w-full flex-1 flex-col bg-zinc-950"
    >
      <div
        data-testid="played-cards-scroll"
        style={{ touchAction: 'pan-x' }}
        className="thin-scroll flex min-h-0 flex-1 items-start gap-2.5 overflow-x-auto overflow-y-hidden overscroll-x-contain px-1.5 py-1.5"
      >
        {groups.map((group) => {
          const isEffectStack = group.id === 'tap' || group.id === 'trigger';
          const peekCqw = group.landscape
            ? CARD_ON_MAT_CQW.landscapePeek
            : isEffectStack
              ? CARD_ON_MAT_CQW.portraitEffectPeek
              : CARD_ON_MAT_CQW.portraitPeek;
          return (
            <PlayedGroupStack
              key={group.id}
              group={group}
              inspected={inspected}
              isViewingSelf={isViewingSelf}
              metrics={{
                width: `${group.landscape ? CARD_ON_MAT_CQW.landscapeW : CARD_ON_MAT_CQW.portraitW}cqw`,
                height: `${group.landscape ? CARD_ON_MAT_CQW.landscapeH : CARD_ON_MAT_CQW.portraitH}cqw`,
                peek: `${peekCqw}cqw`,
                peekCqw,
              }}
              onOpen={(groupId) =>
                setExpandedPlayedGroup({ playerId: inspected.id, groupId })
              }
            />
          );
        })}
      </div>

      {dimmed && (
        <div
          data-testid="played-cards-dim-scrim"
          className="pointer-events-none absolute inset-0 z-20 bg-black/65"
        />
      )}
    </section>
  );
};
