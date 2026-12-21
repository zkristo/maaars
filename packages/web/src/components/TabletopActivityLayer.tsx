import React, { useEffect, useRef, useState } from 'react';
import { CARDS_BY_ID } from '@maaars/cards';
import { PlayerColor, PlayerView } from '@maaars/engine';
import { CardView } from './CardView';
import { ProjectCardBackFace } from './PlayedCardsArea';
import { PLAYER_COLOR_HEX } from './ResourceIcons';

export type TabletopActivityItem =
  | {
      kind: 'viewerDraw';
      id: string;
      cardIds: string[];
      durationMs: number;
    }
  | {
      kind: 'cardShowcase';
      id: string;
      actorId: string;
      actorName: string;
      actorColor: PlayerColor;
      verb: 'played' | 'activated';
      cardId: string;
      isEvent: boolean;
      durationMs: number;
    }
  | {
      kind: 'opponentDraw';
      id: string;
      actorId: string;
      actorName: string;
      actorColor: PlayerColor;
      count: number;
      durationMs: number;
    }
  | {
      kind: 'actionBanner';
      id: string;
      actorId: string;
      actorName: string;
      actorColor: PlayerColor;
      message: string;
      durationMs: number;
    };

function getLastLogId(view: PlayerView): number {
  return view.log.length > 0 ? view.log[view.log.length - 1].id : 0;
}

function multisetAddedIds(prevIds: string[], nextIds: string[]): string[] {
  const counts = new Map<string, number>();
  for (const id of prevIds) {
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  const added: string[] = [];
  for (const id of nextIds) {
    const rem = counts.get(id) ?? 0;
    if (rem > 0) {
      counts.set(id, rem - 1);
    } else {
      added.push(id);
    }
  }
  return added;
}

/**
 * Pure helper extracting non-blocking draw & opponent-play animation cues between two
 * forward-progressing PlayerView snapshots. Returns [] on mount, Resume, or Undo.
 */
export function extractTabletopActivities(
  prevView: PlayerView,
  nextView: PlayerView,
): TabletopActivityItem[] {
  if (prevView.id !== nextView.id) return [];
  const prevLastLogId = getLastLogId(prevView);
  const nextLastLogId = getLastLogId(nextView);
  if (nextLastLogId <= prevLastLogId) return [];

  const viewerDraws: TabletopActivityItem[] = [];
  const otherItems: TabletopActivityItem[] = [];

  const newLogs = nextView.log.filter((entry) => entry.id > prevLastLogId);
  for (const entry of newLogs) {
    if (!entry.playerId || entry.playerId === nextView.viewerId) continue;
    const actor = nextView.players.find((p) => p.id === entry.playerId);
    if (!actor) continue;

    if (
      (entry.actionKind === 'playCard' ||
        entry.actionKind === 'playPrelude' ||
        entry.actionKind === 'cardAction') &&
      entry.cardId
    ) {
      const card = CARDS_BY_ID[entry.cardId];
      if (!card) continue;
      otherItems.push({
        kind: 'cardShowcase',
        id: `log-${entry.id}`,
        actorId: actor.id,
        actorName: actor.name,
        actorColor: actor.color,
        verb: entry.actionKind === 'cardAction' ? 'activated' : 'played',
        cardId: card.id,
        isEvent: card.type === 'event',
        durationMs: 1150,
      });
    } else if (
      entry.actionKind === 'standardProject' ||
      entry.actionKind === 'milestone' ||
      entry.actionKind === 'award' ||
      entry.actionKind === 'convertPlants' ||
      entry.actionKind === 'convertHeat'
    ) {
      otherItems.push({
        kind: 'actionBanner',
        id: `log-${entry.id}`,
        actorId: actor.id,
        actorName: actor.name,
        actorColor: actor.color,
        message: entry.message,
        durationMs: 900,
      });
    }
  }

  // Detect cards drawn by the viewer outside Setup / Research drafting & buying
  if (
    prevView.viewerId &&
    prevView.viewerId === nextView.viewerId &&
    prevView.phase !== 'SETUP_CHOICE' &&
    prevView.phase !== 'RESEARCH_PHASE'
  ) {
    const prevHand = prevView.viewerPrivate?.hand ?? [];
    const nextHand = nextView.viewerPrivate?.hand ?? [];
    const drawnIds = multisetAddedIds(prevHand, nextHand);
    if (drawnIds.length > 0) {
      viewerDraws.push({
        kind: 'viewerDraw',
        id: `draw-${nextLastLogId}-${drawnIds.join(',')}`,
        cardIds: drawnIds,
        durationMs: 1280,
      });
    }
  }

  // Detect opponent card draws during Prelude / Action phases
  if (
    (prevView.phase === 'PRELUDE_PHASE' || prevView.phase === 'ACTION_PHASE') &&
    nextView.phase !== 'RESEARCH_PHASE'
  ) {
    for (const nextP of nextView.players) {
      if (nextP.id === nextView.viewerId) continue;
      const prevP = prevView.players.find((p) => p.id === nextP.id);
      if (!prevP) continue;
      const delta = nextP.handCount - prevP.handCount;
      if (delta > 0) {
        otherItems.push({
          kind: 'opponentDraw',
          id: `opp-draw-${nextLastLogId}-${nextP.id}`,
          actorId: nextP.id,
          actorName: nextP.name,
          actorColor: nextP.color,
          count: delta,
          durationMs: 850,
        });
      }
    }
  }

  const maxOthers = Math.max(0, 5 - viewerDraws.length);
  const keptOthers = otherItems.length > maxOthers ? otherItems.slice(-maxOthers) : otherItems;
  return [...viewerDraws, ...keptOthers];
}

export const TabletopActivityLayer: React.FC<{ view: PlayerView }> = ({ view }) => {
  const prevViewRef = useRef<PlayerView | null>(null);
  const queueRef = useRef<TabletopActivityItem[]>([]);
  const timerRef = useRef<number | null>(null);
  const [activeItem, setActiveItem] = useState<TabletopActivityItem | null>(null);

  const scheduleNext = () => {
    if (timerRef.current !== null) return;
    const next = queueRef.current.shift() ?? null;
    setActiveItem(next);
    if (!next) return;
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      scheduleNext();
    }, next.durationMs);
  };

  useEffect(() => {
    const prev = prevViewRef.current;
    prevViewRef.current = view;
    if (!prev) return;

    const extracted = extractTabletopActivities(prev, view);
    if (extracted.length === 0) return;

    queueRef.current.push(...extracted);
    if (queueRef.current.length > 6) {
      const draws = queueRef.current.filter((i) => i.kind === 'viewerDraw');
      const rest = queueRef.current.filter((i) => i.kind !== 'viewerDraw');
      queueRef.current = [...draws, ...rest.slice(-Math.max(0, 6 - draws.length))];
    }
    scheduleNext();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, []);

  if (!activeItem) return null;

  return (
    <div
      data-testid="tabletop-activity-layer"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-16 top-10 z-30 flex flex-col items-center justify-center"
    >
      {activeItem.kind === 'viewerDraw' && (() => {
        const cards = activeItem.cardIds
          .slice(0, 4)
          .map((id) => CARDS_BY_ID[id])
          .filter(Boolean);
        const extra = activeItem.cardIds.length - cards.length;
        const spread = cards.length > 1 ? 46 : 0;

        return (
          <div
            key={activeItem.id}
            data-testid="activity-draw-showcase"
            className="pointer-events-none flex flex-col items-center gap-2.5"
          >
            <div className="tm-banner-pop rounded-full border border-sky-400/70 bg-zinc-950/92 px-3.5 py-1 font-display text-xs font-black uppercase tracking-wider text-sky-200 shadow-2xl">
              Drew {activeItem.cardIds.length} {activeItem.cardIds.length === 1 ? 'Card' : 'Cards'}
              {extra > 0 ? ` (+${extra} more)` : ''}
            </div>
            <div
              style={{ perspective: '900px' }}
              className="relative flex h-[224px] w-[300px] items-center justify-center"
            >
              {cards.map((card, idx) => {
                const offset = idx - (cards.length - 1) / 2;
                return (
                  <div
                    key={`${activeItem.id}-${card.id}-${idx}`}
                    data-testid="activity-draw-card"
                    style={
                      {
                        '--fan-x': offset * spread,
                        '--fan-rot': offset * 6,
                        animationDelay: `${idx * 75}ms`,
                        zIndex: idx + 1,
                      } as React.CSSProperties
                    }
                    className="tm-draw-flight absolute h-[224px] w-[160px]"
                  >
                    <div
                      style={{ animationDelay: `${idx * 75}ms` }}
                      className="tm-draw-flip-inner relative h-full w-full"
                    >
                      <div
                        style={{ backfaceVisibility: 'hidden' }}
                        className="absolute inset-0"
                      >
                        <CardView card={card} size="md" />
                      </div>
                      <div
                        style={{
                          backfaceVisibility: 'hidden',
                          transform: 'rotateY(180deg)',
                        }}
                        className="absolute inset-0 overflow-hidden rounded-[9px] border border-zinc-800 bg-[#050608] shadow-2xl"
                      >
                        <ProjectCardBackFace />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })()}

      {activeItem.kind === 'cardShowcase' && (() => {
        const card = CARDS_BY_ID[activeItem.cardId];
        if (!card) return null;
        const swatch = PLAYER_COLOR_HEX[activeItem.actorColor];
        const isLandscape = card.type === 'corporation' || card.type === 'prelude';

        return (
          <div
            key={activeItem.id}
            data-testid="activity-card-showcase"
            className="pointer-events-none flex flex-col items-center gap-2.5"
          >
            <div className="tm-banner-pop flex items-center gap-2 rounded-full border border-amber-400/60 bg-zinc-950/92 px-3.5 py-1 font-display text-xs font-bold tracking-wide text-zinc-100 shadow-2xl">
              <span
                style={{ backgroundColor: swatch.bg }}
                className="h-2.5 w-2.5 shrink-0 rounded-sm border border-white/50 shadow"
              />
              <span>
                {activeItem.actorName} {activeItem.verb}{' '}
                <strong className="text-amber-300">{card.name}</strong>
              </span>
            </div>

            <div style={{ perspective: '900px' }} className="tm-showcase-flight">
              <div
                className={`relative ${
                  isLandscape ? 'h-[160px] w-[224px]' : 'h-[224px] w-[160px]'
                } ${activeItem.isEvent ? 'tm-showcase-event-flip' : ''}`}
              >
                <div
                  style={{ backfaceVisibility: 'hidden' }}
                  className="absolute inset-0"
                >
                  <CardView card={card} size="md" playerColor={activeItem.actorColor} />
                </div>
                {activeItem.isEvent && (
                  <div
                    style={{
                      backfaceVisibility: 'hidden',
                      transform: 'rotateY(180deg)',
                    }}
                    className="absolute inset-0 overflow-hidden rounded-[9px] border border-zinc-800 bg-[#050608] shadow-2xl"
                  >
                    <ProjectCardBackFace />
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {activeItem.kind === 'opponentDraw' && (() => {
        const swatch = PLAYER_COLOR_HEX[activeItem.actorColor];
        const previewCount = Math.min(3, activeItem.count);
        return (
          <div
            key={activeItem.id}
            data-testid="activity-action-banner"
            className="tm-banner-pop flex items-center gap-2.5 rounded-xl border border-zinc-600/80 bg-zinc-950/92 px-3.5 py-2 shadow-2xl"
          >
            <div className="relative flex h-10 w-9 shrink-0 items-center justify-center">
              {Array.from({ length: previewCount }).map((_, idx) => (
                <div
                  key={idx}
                  style={{
                    transform: `translateX(${(idx - (previewCount - 1) / 2) * 5}px) rotate(${(idx - (previewCount - 1) / 2) * 8}deg)`,
                    zIndex: idx + 1,
                  }}
                  className="absolute h-9 w-6 overflow-hidden rounded-[3px] border border-zinc-700 bg-[#050608] shadow"
                >
                  <ProjectCardBackFace />
                </div>
              ))}
            </div>
            <div className="flex items-center gap-1.5 font-display text-xs font-bold text-zinc-100">
              <span
                style={{ backgroundColor: swatch.bg }}
                className="h-2.5 w-2.5 shrink-0 rounded-sm border border-white/50"
              />
              <span>
                {activeItem.actorName} drew {activeItem.count}{' '}
                {activeItem.count === 1 ? 'card' : 'cards'}
              </span>
            </div>
          </div>
        );
      })()}

      {activeItem.kind === 'actionBanner' && (() => {
        const swatch = PLAYER_COLOR_HEX[activeItem.actorColor];
        return (
          <div
            key={activeItem.id}
            data-testid="activity-action-banner"
            className="tm-banner-pop flex max-w-[90vw] items-center gap-2 rounded-full border border-amber-400/65 bg-zinc-950/92 px-4 py-1.5 font-display text-xs font-bold text-zinc-100 shadow-2xl"
          >
            <span
              style={{ backgroundColor: swatch.bg }}
              className="h-2.5 w-2.5 shrink-0 rounded-sm border border-white/50"
            />
            <span className="truncate">{activeItem.message}</span>
          </div>
        );
      })()}
    </div>
  );
};
