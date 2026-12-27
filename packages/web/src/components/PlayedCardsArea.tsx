import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { CardDef } from '@maaars/cards';
import { PlayerView } from '@maaars/engine';
import { PlayedCardGroupId, useTabletopUiStore } from '../store/useTabletopUiStore';
import { computeBoardScoringHighlights } from '../utils/finalScoringHelpers';
import { CARD_ON_MAT_CQW } from '../utils/physicalProportions';
import { getProjectCardBackUrl, TABLETOP_ASSET_URLS } from '../utils/tabletopAssets';
import { getPlayedCardGroups, PlayedCardGroup } from '../utils/viewHelpers';
import { CardView } from './CardView';

const MAX_STACK_PREVIEW = 3;
const COLUMN_GAP_CQW = 2;
/** Shown while the space can't be measured. */
const DEFAULT_SIZE = { width: 0, height: 0 };

/** Follows the size of the space that a stack lies in. */
function useElementSize<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const [size, setSize] = useState(DEFAULT_SIZE);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const measure = () => setSize({ width: el.clientWidth, height: el.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, size] as const;
}

/** How many cards show at least their top edge in the space that a stack has. */
function countFittingCards(size: { width: number; height: number }, peekCqw: number): number {
  if (!size.width) return MAX_STACK_PREVIEW;
  return Math.max(1, Math.floor(size.height / ((peekCqw / 100) * size.width)));
}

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
  newCardIds: Set<string>;
  pulseEventBack: boolean;
  metrics: StackMetrics;
  maxVisible?: number;
  fullWidth?: boolean;
  onOpen: (groupId: PlayedCardGroupId) => void;
}> = ({
  group,
  inspected,
  newCardIds,
  pulseEventBack,
  metrics,
  maxVisible = MAX_STACK_PREVIEW,
  fullWidth = false,
  onOpen,
}) => {
  const isEvents = group.id === 'events';
  const totalCount = isEvents
    ? group.faceDownCount ?? group.cards.length
    : group.cards.length;
  const { width, height, peek, peekCqw } = metrics;
  const visibleCards: CardDef[] = isEvents ? [] : group.cards.slice(-maxVisible);
  const visibleBackCount = isEvents ? Math.min(totalCount, maxVisible) : 0;
  const hiddenCount = isEvents
    ? totalCount - visibleBackCount
    : totalCount - visibleCards.length;
  const allowActionMarkers = group.id === 'corp' || group.id === 'tap';
  const visibleCount = isEvents ? visibleBackCount : visibleCards.length;

  const stackContent = (
    <>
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
      className={`flex ${fullWidth ? 'w-full' : ''} shrink-0 flex-col items-start gap-1 text-left focus:outline-none`}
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


  return (
    <>
      <PlayedGroupStack
        group={corpGroup}
        inspected={inspected}
        isViewingSelf={isViewingSelf}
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

/** The cards with actions, in the space between the corporation and the edge of the table. */
export const PlayedActionsColumn: React.FC<{
  view: PlayerView;
  inspectedPlayerId: string;
  dimmed?: boolean;
}> = ({ view, inspectedPlayerId, dimmed = false }) => {
  const setExpandedPlayedGroup = useTabletopUiStore((s) => s.setExpandedPlayedGroup);
  const { inspected, isViewingSelf } = resolveInspectedPlayer(view, inspectedPlayerId);
  const { newCardIds, pulseEventBack } = usePlayedStackPulse(view, inspected);
  const [ref, size] = useElementSize<HTMLDivElement>();
  const group = getPlayedCardGroups(view, inspected, isViewingSelf).find((g) => g.id === 'tap');
  const peekCqw = (CARD_ON_MAT_CQW.portraitEffectPeek / CARD_ON_MAT_CQW.portraitW) * 100;

  return (
    <div
      ref={ref}
      style={{ containerType: 'inline-size' }}
      className="relative min-h-0 flex-1 overflow-hidden"
    >
      {group && (
        <PlayedGroupStack
          group={group}
          inspected={inspected}
          isViewingSelf={isViewingSelf}
          newCardIds={newCardIds}
          pulseEventBack={pulseEventBack}
          maxVisible={countFittingCards(size, peekCqw)}
          metrics={{ width: '100%', height: '140cqw', peek: `${peekCqw}cqw`, peekCqw }}
          fullWidth
          onOpen={(groupId) => setExpandedPlayedGroup({ playerId: inspected.id, groupId })}
        />
      )}
      {dimmed && <div className="pointer-events-none absolute inset-0 z-20 bg-black/65" />}
    </div>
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
  const [ref, size] = useElementSize<HTMLDivElement>();
  let groups = getPlayedCardGroups(view, inspected, isViewingSelf).filter(
    (g) => !excludeGroupIds.includes(g.id),
  );
  // Both kinds of ongoing effect lie in one stack, so that every stack fits next to the others
  const triggers = groups.find((g) => g.id === 'trigger');
  const continuous = groups.find((g) => g.id === 'continuous');
  if (triggers && continuous) {
    groups = groups
      .filter((g) => g !== continuous)
      .map((g) => (g === triggers ? { ...g, cards: [...g.cards, ...continuous.cards] } : g));
  }
  const columns = Math.max(3, groups.length);
  const widthCqw = (100 - (columns - 1) * COLUMN_GAP_CQW) / columns;

  return (
    <section
      data-testid="played-cards-area"
      aria-label="Played Cards"
      style={{ containerType: 'inline-size' }}
      className="relative flex min-h-0 w-full flex-1 flex-col bg-zinc-950"
    >
      <div
        ref={ref}
        data-testid="played-cards-scroll"
        style={{ gap: `${COLUMN_GAP_CQW}cqw` }}
        className="flex min-h-0 flex-1 items-start overflow-hidden"
      >
        {groups.map((group) => {
          const isEffectStack = group.id === 'trigger' || group.id === 'continuous';
          const peekCqw =
            (widthCqw * (isEffectStack ? CARD_ON_MAT_CQW.portraitEffectPeek : CARD_ON_MAT_CQW.portraitPeek)) /
            CARD_ON_MAT_CQW.portraitW;
          const fitting = countFittingCards(size, peekCqw);
          return (
            <PlayedGroupStack
              key={group.id}
              group={group}
              inspected={inspected}
              isViewingSelf={isViewingSelf}
              newCardIds={newCardIds}
              pulseEventBack={pulseEventBack}
              maxVisible={group.id === 'events' ? Math.min(3, fitting) : fitting}
              metrics={{
                width: `${widthCqw}cqw`,
                height: `${widthCqw * 1.4}cqw`,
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

/**
 * At final scoring only the cards that add or take away points stay on the table,
 * laid side by side in one row that scrolls left to right.
 */
export const ScoringCardsRow: React.FC<{
  view: PlayerView;
  playerId: string;
}> = ({ view, playerId }) => {
  const setLightboxCard = useTabletopUiStore((s) => s.setLightboxCard);
  const { inspected } = resolveInspectedPlayer(view, playerId);
  const { scoringCards } = computeBoardScoringHighlights(view, inspected.id);

  return (
    <section
      data-testid="scoring-cards-row"
      aria-label="Cards that change the score"
      style={{ containerType: 'size' }}
      className="relative min-h-0 w-full flex-1 bg-zinc-950"
    >
      <div
        style={{ touchAction: 'pan-x' }}
        className="thin-scroll flex h-full items-start gap-3 overflow-x-auto overflow-y-hidden overscroll-x-contain px-2 pt-4"
      >
        {scoringCards.map(({ card, vp }) => {
          const landscape = card.type === 'corporation' || card.type === 'prelude';
          return (
            <button
              key={card.id}
              type="button"
              data-scoring-card-id={card.id}
              aria-label={`${card.name}: ${vp} points`}
              onClick={() => setLightboxCard(card)}
              style={{
                width: landscape
                  ? 'clamp(120px, calc((100cqh - 2rem) * 1.4), 58cqw)'
                  : 'clamp(86px, calc((100cqh - 2rem) * 0.714), 40cqw)',
              }}
              className="shrink-0 text-left"
            >
              <CardView
                card={card}
                size="stack"
                fluid
                stacked
                resourceCount={inspected.cardResources[card.id] ?? 0}
                scoredVp={vp}
                playerColor={inspected.color}
              />
            </button>
          );
        })}
      </div>
    </section>
  );
};
