import React, { useEffect, useRef, useState } from 'react';
import { CardDef } from '@maaars/cards';
import { computeCardVp, PlayerView } from '@maaars/engine';
import { PlayedCardGroupId, useTabletopUiStore } from '../store/useTabletopUiStore';
import { CARD_ON_MAT_CQW } from '../utils/physicalProportions';
import { getProjectCardBackUrl, TABLETOP_ASSET_URLS } from '../utils/tabletopAssets';
import { getPlayedCardGroups, PlayedCardGroup, viewToQueryState } from '../utils/viewHelpers';
import { CardView } from './CardView';

const MAX_STACK_PREVIEW = 3;

const GROUP_SHORT_LABELS: Record<PlayedCardGroup['id'], string> = {
  corp: 'Corp',
  tap: 'Tap',
  trigger: 'Triggers',
  continuous: 'Effects',
  automated: 'Green',
  events: 'Events',
  scoring: 'VP',
};

function getLastLogId(view: PlayerView): number {
  return view.log.length > 0 ? view.log[view.log.length - 1].id : 0;
}

function usePlayedStackPulse(
  view: PlayerView,
  inspected: PlayerView['players'][number],
): { newCardIds: Set<string>; pulseEventBack: boolean } {
  const prevRef = useRef<{
    gameId: string;
    playerId: string;
    lastLogId: number;
    cardIds: Set<string>;
    eventsCount: number;
  } | null>(null);
  const [pulseState, setPulseState] = useState<{
    newCardIds: Set<string>;
    pulseEventBack: boolean;
  }>({ newCardIds: new Set(), pulseEventBack: false });

  const lastLogId = getLastLogId(view);
  const ownedIds = [
    ...(inspected.corporationId ? [inspected.corporationId] : []),
    ...inspected.tableau,
  ];
  const ownedKey = ownedIds.join(',');
  const eventsCount = inspected.playedEvents.length;

  useEffect(() => {
    const prev = prevRef.current;
    const currentSet = new Set(ownedKey ? ownedKey.split(',') : []);
    prevRef.current = {
      gameId: view.id,
      playerId: inspected.id,
      lastLogId,
      cardIds: currentSet,
      eventsCount,
    };

    if (
      !prev ||
      prev.gameId !== view.id ||
      prev.playerId !== inspected.id ||
      lastLogId <= prev.lastLogId
    ) {
      return;
    }

    const added = new Set<string>();
    for (const id of currentSet) {
      if (!prev.cardIds.has(id)) added.add(id);
    }
    const eventAdded = eventsCount > prev.eventsCount;
    if (added.size === 0 && !eventAdded) return;

    setPulseState({ newCardIds: added, pulseEventBack: eventAdded });
    const timer = window.setTimeout(() => {
      setPulseState({ newCardIds: new Set(), pulseEventBack: false });
    }, 520);
    return () => window.clearTimeout(timer);
  }, [view.id, inspected.id, lastLogId, ownedKey, eventsCount]);

  return pulseState;
}

/**
 * Shared real-life Terraforming Mars project card back face with wsrv -> direct -> SVG fallback.
 */
export const ProjectCardBackFace: React.FC<{ className?: string }> = ({ className = '' }) => {
  const [imgStage, setImgStage] = useState<'wsrv' | 'direct' | 'svg'>('wsrv');

  if (imgStage === 'wsrv') {
    return (
      <img
        src={getProjectCardBackUrl(160, 82)}
        alt="Terraforming Mars project card back"
        draggable={false}
        decoding="async"
        loading="lazy"
        onError={() => setImgStage('direct')}
        className={`h-full w-full scale-[1.03] select-none object-cover ${className}`}
      />
    );
  }
  if (imgStage === 'direct') {
    return (
      <img
        src={TABLETOP_ASSET_URLS.projectCardBack}
        alt="Terraforming Mars project card back"
        draggable={false}
        decoding="async"
        loading="lazy"
        onError={() => setImgStage('svg')}
        className={`h-full w-full scale-[1.03] select-none object-cover ${className}`}
      />
    );
  }
  return (
    <svg
      viewBox="0 0 100 140"
      className={`h-full w-full ${className}`}
      aria-label="Terraforming Mars project card back"
    >
      <defs>
        <radialGradient id="tm-back-atmo" cx="52%" cy="49%" r="36%">
          <stop offset="68%" stopColor="#8bd48c" stopOpacity="0.45" />
          <stop offset="86%" stopColor="#3f8f4b" stopOpacity="0.18" />
          <stop offset="100%" stopColor="#050608" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="tm-back-mars" x1="15%" y1="30%" x2="88%" y2="75%">
          <stop offset="0%" stopColor="#6c1c09" />
          <stop offset="28%" stopColor="#cf5518" />
          <stop offset="56%" stopColor="#d87f35" />
          <stop offset="72%" stopColor="#5a8f34" />
          <stop offset="100%" stopColor="#1e4421" />
        </linearGradient>
        <radialGradient id="tm-back-shade" cx="35%" cy="38%" r="60%">
          <stop offset="55%" stopColor="#000" stopOpacity="0" />
          <stop offset="100%" stopColor="#020305" stopOpacity="0.82" />
        </radialGradient>
      </defs>
      <rect width="100" height="140" fill="#040507" />
      <circle cx="14" cy="22" r="0.8" fill="#ffffff" opacity="0.7" />
      <circle cx="29" cy="14" r="0.6" fill="#d9e6ff" opacity="0.55" />
      <circle cx="77" cy="16" r="2.2" fill="#e6f2ff" opacity="0.92" />
      <circle cx="77" cy="16" r="4.5" fill="#9bc8ff" opacity="0.22" />
      <circle cx="88" cy="34" r="0.7" fill="#fff" opacity="0.6" />
      <circle cx="19" cy="112" r="0.7" fill="#fff" opacity="0.6" />
      <circle cx="64" cy="122" r="0.8" fill="#d9e6ff" opacity="0.5" />
      <circle cx="83" cy="104" r="0.6" fill="#fff" opacity="0.45" />
      <circle cx="38" cy="126" r="0.6" fill="#fff" opacity="0.5" />
      <circle cx="51" cy="68" r="37" fill="url(#tm-back-atmo)" />
      <circle cx="51" cy="68" r="29" fill="url(#tm-back-mars)" />
      <path d="M31 74 C44 69, 55 71, 74 63" stroke="#182b18" strokeWidth="2.1" fill="none" opacity="0.72" />
      <circle cx="36" cy="70" r="2.3" fill="#4f1a08" opacity="0.55" />
      <circle cx="51" cy="68" r="29" fill="url(#tm-back-shade)" />
    </svg>
  );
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

const ProjectCardBack: React.FC<{
  idx: number;
  width: string;
  height: string;
  peek: string;
  newlyPlayed?: boolean;
}> = ({ idx, width, height, peek, newlyPlayed = false }) => (
  <div
    data-card-back="project"
    data-newly-played={newlyPlayed ? 'true' : undefined}
    style={{ top: `calc(${idx} * ${peek})`, zIndex: idx + 1, width, height }}
    className={`pointer-events-none absolute left-0 overflow-hidden rounded-[9px] border border-zinc-800/95 bg-[#050608] ring-1 ring-inset ring-white/10 shadow-[0_-1px_3px_rgba(0,0,0,0.85),0_4px_10px_rgba(0,0,0,0.75)] ${
      newlyPlayed ? 'tm-event-stack-flip' : ''
    }`}
  >
    <ProjectCardBackFace />
  </div>
);

const PlayedGroupStack: React.FC<{
  group: PlayedCardGroup;
  inspected: PlayerView['players'][number];
  isViewingSelf: boolean;
  isGameOver: boolean;
  cardVpById: Record<string, number>;
  newCardIds: Set<string>;
  pulseEventBack: boolean;
  metrics: StackMetrics;
  fullWidth?: boolean;
  onOpen: (groupId: PlayedCardGroupId) => void;
}> = ({
  group,
  inspected,
  isGameOver,
  cardVpById,
  newCardIds,
  pulseEventBack,
  metrics,
  fullWidth = false,
  onOpen,
}) => {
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
  const visibleCount = isEvents ? visibleBackCount : visibleCards.length;
  const groupVp = isGameOver
    ? group.cards.reduce((sum, c) => sum + (cardVpById[c.id] ?? 0), 0)
    : 0;

  const stackContent = (
    <>
      <div className="flex w-full items-center justify-between gap-1 px-0.5 text-[9px] font-display font-bold uppercase tracking-wider text-zinc-400 group-hover:text-amber-300">
        <span className="truncate">{GROUP_SHORT_LABELS[group.id]}</span>
        <span className="flex shrink-0 items-center gap-1">
          {isGameOver && groupVp !== 0 && (
            <span
              className={`rounded px-1 font-mono text-[8.5px] font-black leading-tight ${
                groupVp > 0
                  ? 'bg-amber-500/90 text-zinc-950'
                  : 'bg-rose-700/90 text-white'
              }`}
            >
              {groupVp > 0 ? `+${groupVp} VP` : `${groupVp} VP`}
            </span>
          )}
          <span className="font-mono text-[9px] text-zinc-500 group-hover:text-amber-300">
            {totalCount}
          </span>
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
          ? Array.from({ length: visibleBackCount }).map((_, i) => (
              <ProjectCardBack
                key={`event-back-${i}`}
                idx={i}
                width={width}
                height={height}
                peek={peek}
                newlyPlayed={pulseEventBack && i === visibleBackCount - 1}
              />
            ))
          : visibleCards.map((card, i) => {
              const newlyPlayed = newCardIds.has(card.id);
              return (
                <div
                  key={card.id}
                  data-played-card-id={card.id}
                  data-newly-played={newlyPlayed ? 'true' : undefined}
                  data-stack-w-cqw={
                    group.landscape ? CARD_ON_MAT_CQW.landscapeW : CARD_ON_MAT_CQW.portraitW
                  }
                  data-stack-peek-cqw={peekCqw}
                  style={{ top: `calc(${i} * ${peek})`, width, zIndex: i + 1 }}
                  className={`pointer-events-none absolute left-0 ${
                    newlyPlayed ? 'tm-card-stack-land' : ''
                  }`}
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
                    scoredVp={isGameOver ? cardVpById[card.id] ?? 0 : undefined}
                    playerColor={inspected.color}
                  />
                </div>
              );
            })}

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
  const { newCardIds, pulseEventBack } = usePlayedStackPulse(view, inspected);
  const corpGroup = getPlayedCardGroups(view, inspected, isViewingSelf).find(
    (g) => g.id === 'corp',
  );

  if (!corpGroup || corpGroup.cards.length === 0) return null;

  const isGameOver = view.phase === 'GAME_OVER';
  const cardVpById: Record<string, number> = {};
  if (isGameOver) {
    const queryState = viewToQueryState(view);
    for (const c of corpGroup.cards) {
      cardVpById[c.id] = computeCardVp(queryState, inspected.id, c.id);
    }
  }

  return (
    <>
      <PlayedGroupStack
        group={corpGroup}
        inspected={inspected}
        isViewingSelf={isViewingSelf}
        isGameOver={isGameOver}
        cardVpById={cardVpById}
        newCardIds={newCardIds}
        pulseEventBack={pulseEventBack}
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
  const { newCardIds, pulseEventBack } = usePlayedStackPulse(view, inspected);
  const groups = getPlayedCardGroups(view, inspected, isViewingSelf).filter(
    (g) => !excludeGroupIds.includes(g.id),
  );
  const isGameOver = view.phase === 'GAME_OVER';
  const cardVpById: Record<string, number> = {};
  if (isGameOver) {
    const queryState = viewToQueryState(view);
    for (const g of groups) {
      for (const c of g.cards) {
        cardVpById[c.id] = computeCardVp(queryState, inspected.id, c.id);
      }
    }
  }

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
              isGameOver={isGameOver}
              cardVpById={cardVpById}
              newCardIds={newCardIds}
              pulseEventBack={pulseEventBack}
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
