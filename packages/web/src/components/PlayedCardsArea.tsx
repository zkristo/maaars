import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { CardDef } from '@maaars/cards';
import { PlayerView } from '@maaars/engine';
import { PlayedCardGroupId, useTabletopUiStore } from '../store/useTabletopUiStore';
import { computeBoardScoringHighlights } from '../utils/finalScoringHelpers';
import { CARD_EFFECT_AREA_END_PCT } from '../utils/cardLayoutGeometry';
import { CARD_ON_MAT_CQW } from '../utils/physicalProportions';
import { getProjectCardBackUrl, TABLETOP_ASSET_URLS } from '../utils/tabletopAssets';
import { getPlayedCardGroups, PlayedCardGroup } from '../utils/viewHelpers';
import { CardView } from './CardView';

/** Cards shown per stack while the space can't be measured. */
const MAX_STACK_PREVIEW = 3;
/** Face-down events all look the same, so a few are enough. */
const MAX_EVENT_BACKS = 3;
const COLUMN_GAP_CQW = 2;
/** The stacks that lie under the mat; the others lie next to it. */
const GROUPS_UNDER_MAT: PlayedCardGroupId[] = ['effects', 'automated', 'events'];

/** Follows the height of the space that a stack lies in, in hundredths of its width (cqw). */
function useRoomCqw<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const [room, setRoom] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const measure = () =>
      setRoom(el.clientWidth ? (el.clientHeight / el.clientWidth) * 100 : null);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, room] as const;
}

/** How many cards from the top of the stack show the part of them that matters. */
function countFittingCards(peeks: number[], roomCqw: number | null): number {
  if (roomCqw === null) return MAX_STACK_PREVIEW;
  let used = 0;
  let count = 0;
  for (const peek of [...peeks].reverse()) {
    used += peek;
    if (used > roomCqw) break;
    count += 1;
  }
  return Math.max(1, count);
}

const PORTRAIT_RATIO = 1.4;

/** Leaves the cost, tags and name of a covered card in view. */
const titlePeek = (widthCqw: number) =>
  (widthCqw * CARD_ON_MAT_CQW.portraitPeek) / CARD_ON_MAT_CQW.portraitW;

/** Leaves the cost, requirement and tags of a covered card in view, which is all that a green card
    needs once it's played. */
const TAGS_END_PCT = 11.3;
const tagsPeek = (widthCqw: number) => (widthCqw * PORTRAIT_RATIO * TAGS_END_PCT) / 100;

/** The same for the landscape cards: a prelude leaves its tags in view, a corporation its effect. */
const LANDSCAPE_TAGS_END_PCT = 17.3;
const landscapePeek = (card: CardDef) =>
  (CARD_EFFECT_AREA_END_PCT[card.id] ?? LANDSCAPE_TAGS_END_PCT) / PORTRAIT_RATIO;

/** Leaves the whole action or effect of a covered card in view. */
const effectPeek = (widthCqw: number, card: CardDef) => {
  const endPct = CARD_EFFECT_AREA_END_PCT[card.id];
  return endPct ? (widthCqw * PORTRAIT_RATIO * endPct) / 100 : titlePeek(widthCqw);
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

/** Sizes in hundredths of the width of the space that the stack lies in (cqw). */
interface StackMetrics {
  widthCqw: number;
  heightCqw: number;
  /** How much of a card stays in view under the next one. */
  peekCqw: (card: CardDef) => number;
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
  top: string;
  width: string;
  height: string;
  newlyPlayed?: boolean;
}> = ({ idx, top, width, height, newlyPlayed = false }) => (
  <div
    data-card-back="project"
    data-newly-played={newlyPlayed ? 'true' : undefined}
    style={{ top, zIndex: idx + 1, width, height }}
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
  roomCqw?: number | null;
  /** The next stack lies on the last card, right below the part of it that matters. */
  lastCovered?: boolean;
  fullWidth?: boolean;
  onOpen: (groupId: PlayedCardGroupId) => void;
}> = ({
  group,
  inspected,
  newCardIds,
  pulseEventBack,
  metrics,
  roomCqw = null,
  lastCovered = false,
  fullWidth = false,
  onOpen,
}) => {
  const isEvents = group.id === 'events';
  const totalCount = isEvents
    ? group.faceDownCount ?? group.cards.length
    : group.cards.length;
  const peeks = group.cards.map(metrics.peekCqw);
  const fitting = Math.min(totalCount, countFittingCards(peeks, roomCqw));
  const visibleCount = isEvents ? Math.min(MAX_EVENT_BACKS, fitting) : fitting;
  const hiddenCount = totalCount - visibleCount;
  const visibleCards: CardDef[] = isEvents ? [] : group.cards.slice(-visibleCount);
  const visiblePeeks = peeks.slice(-visibleCount);
  const topCqw = (i: number) => visiblePeeks.slice(0, i).reduce((sum, peek) => sum + peek, 0);
  const lastInViewCqw = lastCovered ? visiblePeeks[visibleCount - 1] : metrics.heightCqw;
  const stackHeightCqw = topCqw(visibleCount - 1) + lastInViewCqw;
  const cardTop = (i: number) => `calc(${topCqw(i)}cqw)`;
  const width = `${metrics.widthCqw}cqw`;
  const allowActionMarkers = group.id === 'corp' || group.id === 'tap';

  const stackContent = (
    <>
      <div
        data-testid={isEvents ? 'played-events-back-pile' : undefined}
        style={{
          width,
          height: `calc(${stackHeightCqw}cqw)`,
        }}
        className="relative shrink-0"
      >
        {isEvents
          ? Array.from({ length: visibleCount }).map((_, i) => (
              <ProjectCardBack
                key={`event-back-${i}`}
                idx={i}
                top={cardTop(i)}
                width={width}
                height={`${metrics.heightCqw}cqw`}
                newlyPlayed={pulseEventBack && i === visibleCount - 1}
              />
            ))
          : visibleCards.map((card, i) => {
              const newlyPlayed = newCardIds.has(card.id);
              return (
                <div
                  key={card.id}
                  data-played-card-id={card.id}
                  data-newly-played={newlyPlayed ? 'true' : undefined}
                  style={{ top: cardTop(i), width, zIndex: i + 1 }}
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
  /** The action cards continue the stack. */
  covered?: boolean;
  dimmed?: boolean;
}> = ({ view, inspectedPlayerId, covered = false, dimmed = false }) => {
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
        roomCqw={Infinity}
        lastCovered={covered}
        metrics={{ widthCqw: 100, heightCqw: 100 / PORTRAIT_RATIO, peekCqw: landscapePeek }}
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
  const [ref, roomCqw] = useRoomCqw<HTMLDivElement>();
  const group = getPlayedCardGroups(view, inspected, isViewingSelf).find((g) => g.id === 'tap');

  return (
    <div
      ref={ref}
      data-testid="played-actions-column"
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
          roomCqw={roomCqw}
          metrics={{
            widthCqw: 100,
            heightCqw: 100 * PORTRAIT_RATIO,
            peekCqw: (card) => effectPeek(100, card),
          }}
          fullWidth
          onOpen={(groupId) => setExpandedPlayedGroup({ playerId: inspected.id, groupId })}
        />
      )}
      {dimmed && (
        <div
          data-testid="played-cards-dim-scrim"
          className="pointer-events-none absolute inset-0 z-20 bg-black/65"
        />
      )}
    </div>
  );
};

export const PlayedCardsArea: React.FC<{
  view: PlayerView;
  inspectedPlayerId: string;
  dimmed?: boolean;
}> = ({ view, inspectedPlayerId, dimmed = false }) => {
  const setExpandedPlayedGroup = useTabletopUiStore((s) => s.setExpandedPlayedGroup);
  const { inspected, isViewingSelf } = resolveInspectedPlayer(view, inspectedPlayerId);
  const { newCardIds, pulseEventBack } = usePlayedStackPulse(view, inspected);
  const [ref, roomCqw] = useRoomCqw<HTMLDivElement>();
  const groups = getPlayedCardGroups(view, inspected, isViewingSelf).filter((g) =>
    GROUPS_UNDER_MAT.includes(g.id),
  );
  const widthCqw =
    (100 - (GROUPS_UNDER_MAT.length - 1) * COLUMN_GAP_CQW) / GROUPS_UNDER_MAT.length;

  return (
    <section
      data-testid="played-cards-area"
      aria-label="Played Cards"
      style={{ containerType: 'inline-size' }}
      className="relative flex min-h-0 w-full flex-1 flex-col bg-zinc-950"
    >
      <div
        ref={ref}
        data-testid="played-cards-row"
        style={{ gap: `${COLUMN_GAP_CQW}cqw` }}
        className="flex min-h-0 flex-1 items-start overflow-hidden"
      >
        {groups.map((group) => (
          <PlayedGroupStack
            key={group.id}
            group={group}
            inspected={inspected}
            isViewingSelf={isViewingSelf}
            newCardIds={newCardIds}
            pulseEventBack={pulseEventBack}
            roomCqw={roomCqw}
            metrics={{
              widthCqw,
              heightCqw: widthCqw * PORTRAIT_RATIO,
              peekCqw: (card) => {
                if (group.id === 'effects') return effectPeek(widthCqw, card);
                return group.id === 'automated' ? tagsPeek(widthCqw) : titlePeek(widthCqw);
              },
            }}
            onOpen={(groupId) => setExpandedPlayedGroup({ playerId: inspected.id, groupId })}
          />
        ))}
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
