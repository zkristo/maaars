import React, { useEffect, useState } from 'react';
import { CardDef, getCardOrThrow } from '@maaars/cards';
import {
  canPlayPreludeCard,
  getPaymentCapabilities,
  PlayerCommand,
  PlayerView,
} from '@maaars/engine';
import { Trophy, Undo2 } from 'lucide-react';
import { viewToQueryState } from '../utils/viewHelpers';
import { CardGrid, CardGridModalShell, useCardGridPressHandlers } from './CardGridOverlay';
import { CardView } from './CardView';

export const SetupModal: React.FC<{
  view: PlayerView;
  onInspectCard: (card: CardDef) => void;
  onCommand: (cmd: PlayerCommand) => void;
}> = ({ view, onInspectCard, onCommand }) => {
  const viewer = view.players.find((p) => p.id === view.viewerId);
  const offer = view.viewerPrivate?.setupOffer;

  const [corpId, setCorpId] = useState<string>('');
  const [preludeIds, setPreludeIds] = useState<string[]>([]);
  const [keepIds, setKeepIds] = useState<string[]>([]);

  useEffect(() => {
    setCorpId('');
    setPreludeIds([]);
    setKeepIds([]);
  }, [view.viewerId, offer?.corporationIds.join(',')]);

  if (!viewer || !offer || viewer.setupSubmitted) {
    return (
      <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
        <div className="rounded-xl border border-zinc-700 bg-zinc-900 p-6 text-center shadow-2xl">
          <div className="font-display text-lg font-bold text-amber-300">
            Waiting for Other Players...
          </div>
          <p className="mt-2 text-sm text-zinc-400">
            {view.players.filter((p) => p.setupSubmitted).length} / {view.players.length} players ready.
          </p>
        </div>
      </div>
    );
  }

  const corp = corpId ? getCardOrThrow(corpId) : null;
  const isBeginner = corp?.id === 'beginner_corporation';
  const startingMc = corp ? (corp.startingMegaCredits ?? 0) : null;
  const projectCost = isBeginner ? 0 : keepIds.length * 3;
  const remainingMc = startingMc !== null ? startingMc - projectCost : null;
  const validPreludes = !view.options.prelude || preludeIds.length === 2;
  const canSubmit = Boolean(corp) && remainingMc !== null && remainingMc >= 0 && validPreludes;

  return (
    <CardGridModalShell
      title={`Corporation & Initial Research · ${viewer.name}`}
      subtitle={`Choose 1 Corporation${
        view.options.prelude ? ', 2 Preludes,' : ''
      } and Project cards to keep (3 M€ each).`}
      maxWidthClass="max-w-5xl"
      rightSlot={
        <div className="rounded-lg border border-amber-500/40 bg-zinc-950 px-3 py-1 text-right">
          <div className="text-[10px] uppercase text-zinc-400">Starting M€ After Buy</div>
          <div
            className={`font-display text-base font-black sm:text-lg ${
              remainingMc === null
                ? 'text-zinc-400'
                : remainingMc < 0
                  ? 'text-red-400'
                  : 'text-emerald-300'
            }`}
          >
            {remainingMc === null ? '—' : `${remainingMc} M€`}
          </div>
        </div>
      }
      footer={
        <div className="flex items-center justify-between gap-2">
          <div className="text-xs font-bold text-zinc-300">
            Remaining:{' '}
            <span
              className={`font-display font-black ${
                remainingMc === null
                  ? 'text-zinc-400'
                  : remainingMc < 0
                    ? 'text-red-400'
                    : 'text-emerald-300'
              }`}
            >
              {remainingMc === null ? 'Select a corporation' : `${remainingMc} M€`}
            </span>
          </div>
          <button
            type="button"
            disabled={!canSubmit}
            onClick={() =>
              onCommand({
                type: 'SUBMIT_SETUP',
                playerId: viewer.id,
                corporationId: corpId,
                preludeIds,
                keepCardIds: isBeginner ? offer.projectIds : keepIds,
              })
            }
            className="rounded-lg bg-gradient-to-b from-amber-400 to-amber-600 px-4 py-2 font-display text-xs font-black uppercase text-zinc-950 shadow-lg hover:from-amber-300 disabled:opacity-40 sm:px-6 sm:text-sm"
          >
            Confirm Setup &amp; Launch
          </button>
        </div>
      }
    >
      {/* 1. Corporations */}
      <div className="mx-auto w-full max-w-lg">
        <div className="mb-2 text-xs font-bold uppercase tracking-wider text-zinc-300">
          1. Select Corporation ({corpId ? 1 : 0} / 1)
        </div>
        <CardGrid columns="single">
          {offer.corporationIds.map((id) => (
            <CardView
              key={id}
              card={getCardOrThrow(id)}
              fluid
              size="md"
              showFullImage
              selected={corpId === id}
              onClick={() => setCorpId(id)}
              onInspect={onInspectCard}
            />
          ))}
        </CardGrid>
      </div>

      {/* 2. Preludes */}
      {view.options.prelude && offer.preludeIds.length > 0 && (
        <div className="mx-auto mt-5 w-full max-w-lg">
          <div className="mb-2 text-xs font-bold uppercase tracking-wider text-fuchsia-300">
            2. Select 2 Preludes ({preludeIds.length} / 2)
          </div>
          <CardGrid columns="single">
            {offer.preludeIds.map((id) => {
              const selected = preludeIds.includes(id);
              return (
                <CardView
                  key={id}
                  card={getCardOrThrow(id)}
                  fluid
                  size="sm"
                  showFullImage
                  selected={selected}
                  onInspect={onInspectCard}
                  onClick={() =>
                    setPreludeIds((prev) =>
                      prev.includes(id)
                        ? prev.filter((x) => x !== id)
                        : prev.length < 2
                          ? [...prev, id]
                          : [prev[1], id],
                    )
                  }
                />
              );
            })}
          </CardGrid>
        </div>
      )}

      {/* 3. Initial Project Cards */}
      <div className="mt-5">
        <div className="mb-2 text-xs font-bold uppercase tracking-wider text-sky-300">
          {view.options.prelude ? '3.' : '2.'} Select Project Cards to Keep (
          {isBeginner ? 'All 10 free!' : `${keepIds.length} kept · ${projectCost} M€`})
        </div>
        <CardGrid>
          {offer.projectIds.map((id) => {
            const selected = isBeginner || keepIds.includes(id);
            return (
              <CardView
                key={id}
                card={getCardOrThrow(id)}
                fluid
                size="sm"
                selected={selected}
                onInspect={onInspectCard}
                onClick={() => {
                  if (isBeginner) return;
                  setKeepIds((prev) =>
                    prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
                  );
                }}
              />
            );
          })}
        </CardGrid>
      </div>
    </CardGridModalShell>
  );
};

export const PreludeModal: React.FC<{
  view: PlayerView;
  onInspectCard: (card: CardDef) => void;
  onPeekBoard?: () => void;
  onUndo?: () => void;
  undoLabel?: string | null;
  onCommand: (cmd: PlayerCommand) => void;
}> = ({ view, onInspectCard, onPeekBoard, onUndo, undoLabel, onCommand }) => {
  const viewer = view.players.find((p) => p.id === view.viewerId);
  const preludeHand = view.viewerPrivate?.preludeHand ?? [];
  const [preludeHeatMap, setPreludeHeatMap] = useState<Record<string, number>>({});

  useEffect(() => {
    setPreludeHeatMap({});
  }, [view.phase, view.generation, viewer?.id, preludeHand.join(',')]);

  const { consumeLongPress, makeItemHandlers } = useCardGridPressHandlers(
    onInspectCard,
    preludeHand.join(','),
  );

  if (!viewer || preludeHand.length === 0) return null;

  const queryState = viewToQueryState(view);
  const heatCaps = getPaymentCapabilities(queryState, viewer.id, { cost: 1 });
  const showHeatBalance = Boolean(heatCaps.canUseHeat && viewer.stock.heat > 0);

  return (
    <CardGridModalShell
      testId="prelude-play-modal"
      maxWidthClass="max-w-xl"
      borderAccentClass="border-fuchsia-500/40"
      titleColorClass="text-fuchsia-300"
      title={`Prelude Phase · ${viewer.name}`}
      subtitle={`Tap a Prelude card to play it (${preludeHand.length} remaining) · Hold to inspect`}
      rightSlot={
        <div className="flex items-center gap-2">
          <div className="rounded-lg border border-fuchsia-500/35 bg-zinc-950 px-2.5 py-1 text-right">
            <div className="text-[9px] uppercase text-zinc-400">Available</div>
            <div className="font-display text-xs font-black text-emerald-300 sm:text-sm">
              {viewer.stock.megacredits} M€
              {showHeatBalance ? ` · ${viewer.stock.heat} Heat` : ''}
            </div>
          </div>
          {onUndo && (
            <button
              type="button"
              data-testid="modal-undo-btn"
              aria-label={undoLabel ? `Undo ${undoLabel}` : 'Undo'}
              title={undoLabel ? `Undo: ${undoLabel}` : 'Undo last action'}
              onClick={onUndo}
              className="flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800 px-2.5 py-1.5 font-display text-[11px] font-bold uppercase tracking-wide text-zinc-200 hover:border-amber-400 hover:text-white"
            >
              <Undo2 className="h-3.5 w-3.5" />
              <span>Undo</span>
            </button>
          )}
          {onPeekBoard && (
            <button
              type="button"
              data-testid="prelude-peek-board-btn"
              onClick={onPeekBoard}
              className="rounded-lg border border-zinc-700 bg-zinc-800 px-2.5 py-1.5 font-display text-[11px] font-bold uppercase tracking-wide text-zinc-200 hover:border-fuchsia-400 hover:text-white"
            >
              Board
            </button>
          )}
        </div>
      }
    >
      <CardGrid columns="single">
        {preludeHand.map((pid) => {
          const card = getCardOrThrow(pid);
          const check = canPlayPreludeCard(queryState, viewer.id, card);
          const caps =
            check.ok && check.mcCost > 0
              ? getPaymentCapabilities(queryState, viewer.id, { cost: check.mcCost })
              : null;
          const minHeat = caps ? Math.max(0, check.mcCost - viewer.stock.megacredits) : 0;
          const maxHeat =
            caps && caps.canUseHeat ? Math.min(check.mcCost, viewer.stock.heat) : 0;
          const effectiveHeat =
            caps && caps.canUseHeat
              ? Math.max(minHeat, Math.min(preludeHeatMap[pid] ?? 0, maxHeat))
              : 0;
          const showHeatStepper = Boolean(
            check.ok && caps && caps.canUseHeat && viewer.stock.heat > 0 && check.mcCost > 0,
          );

          const playPrelude = () => {
            onCommand({
              type: 'PLAY_PRELUDE',
              playerId: viewer.id,
              cardId: pid,
              ...(check.ok && check.mcCost > 0
                ? {
                    payment: {
                      megacredits: check.mcCost - effectiveHeat,
                      heat: effectiveHeat,
                      steel: 0,
                      titanium: 0,
                      microbes: 0,
                    },
                  }
                : {}),
            });
          };

          return (
            <div key={pid} className="flex flex-col gap-1.5">
              {check.ok ? (
                <div
                  role="button"
                  tabIndex={0}
                  aria-label={`Play ${card.name}`}
                  data-prelude-card-id={pid}
                  {...makeItemHandlers(card, pid)}
                  onClick={() => {
                    if (consumeLongPress(pid)) return;
                    playPrelude();
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      playPrelude();
                    }
                  }}
                  className="cursor-pointer rounded-[10px] focus:outline-none focus:ring-2 focus:ring-fuchsia-400"
                >
                  <CardView card={card} fluid size="md" showFullImage />
                </div>
              ) : (
                <div
                  data-prelude-card-id={pid}
                  {...makeItemHandlers(card, pid)}
                  onClick={() => {
                    if (consumeLongPress(pid)) return;
                    onInspectCard(card);
                  }}
                  className="cursor-pointer rounded-[10px] opacity-90"
                >
                  <CardView
                    card={card}
                    fluid
                    size="md"
                    showFullImage
                    lockedReason={check.reason ?? 'Cannot pay cost'}
                  />
                </div>
              )}

              {showHeatStepper && (
                <div className="flex items-center justify-between rounded-lg border border-orange-500/40 bg-orange-950/40 px-3 py-1.5 text-xs font-bold text-orange-200">
                  <span>
                    Pay: {check.mcCost - effectiveHeat} M€ + {effectiveHeat} Heat
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      aria-label={`Decrease heat for ${card.name}`}
                      disabled={effectiveHeat <= minHeat}
                      onClick={() =>
                        setPreludeHeatMap((prev) => ({
                          ...prev,
                          [pid]: Math.max(minHeat, effectiveHeat - 1),
                        }))
                      }
                      className="rounded border border-zinc-700 bg-zinc-800 px-2 py-0.5 disabled:opacity-40"
                    >
                      -
                    </button>
                    <button
                      type="button"
                      aria-label={`Increase heat for ${card.name}`}
                      disabled={effectiveHeat >= maxHeat}
                      onClick={() =>
                        setPreludeHeatMap((prev) => ({
                          ...prev,
                          [pid]: Math.min(maxHeat, effectiveHeat + 1),
                        }))
                      }
                      className="rounded border border-zinc-700 bg-zinc-800 px-2 py-0.5 disabled:opacity-40"
                    >
                      +
                    </button>
                  </div>
                </div>
              )}

              {!check.ok && (
                <button
                  type="button"
                  onClick={playPrelude}
                  className="w-full rounded-lg border border-amber-500/60 bg-amber-950/55 px-3 py-2 text-xs font-bold text-amber-200 hover:bg-amber-900/65 hover:text-white"
                >
                  Cannot play {card.name} — Discard (+15 M€)
                </button>
              )}
            </div>
          );
        })}
      </CardGrid>
    </CardGridModalShell>
  );
};

export const ResearchModal: React.FC<{
  view: PlayerView;
  onInspectCard: (card: CardDef) => void;
  onUndo?: () => void;
  undoLabel?: string | null;
  onCommand: (cmd: PlayerCommand) => void;
}> = ({ view, onInspectCard, onUndo, undoLabel, onCommand }) => {
  const viewer = view.players.find((p) => p.id === view.viewerId);
  const draftHand = view.viewerPrivate?.draftHand ?? [];
  const offer = view.viewerPrivate?.researchOffer ?? [];
  const [buyIds, setBuyIds] = useState<string[]>([]);
  const [heatToSpend, setHeatToSpend] = useState<number>(0);

  useEffect(() => {
    setBuyIds([]);
    setHeatToSpend(0);
  }, [view.generation, offer.join(',')]);

  if (!viewer) return null;

  const isDrafting =
    view.options.draftVariant && view.players.length > 1 && draftHand.length > 0;
  const waitingDraft =
    isDrafting && viewer.draftPickedThisRound;
  const waitingBuy = !isDrafting && viewer.researchSubmitted;

  if (waitingDraft || waitingBuy) {
    return (
      <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
        <div className="rounded-xl border border-zinc-700 bg-zinc-900 p-6 text-center shadow-2xl">
          <div className="font-display text-base font-bold text-amber-300">
            Waiting for Other Players ({waitingDraft ? 'Drafting' : 'Research Buy'})...
          </div>
          {onUndo && (
            <button
              type="button"
              data-testid="modal-undo-btn"
              aria-label={undoLabel ? `Undo ${undoLabel}` : 'Undo'}
              title={undoLabel ? `Undo: ${undoLabel}` : 'Undo last action'}
              onClick={onUndo}
              className="mx-auto mt-4 flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 font-display text-xs font-bold uppercase tracking-wide text-zinc-200 hover:border-amber-400 hover:text-white"
            >
              <Undo2 className="h-3.5 w-3.5" />
              <span>Undo</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  if (isDrafting) {
    return (
      <CardGridModalShell
        title={`Generation ${view.generation} · Research Draft (${viewer.name})`}
        subtitle={`Pick 1 card to keep; pass remaining ${draftHand.length - 1} to the ${
          view.generation % 2 === 0 ? 'left' : 'right'
        }.`}
        borderAccentClass="border-sky-500/40"
        titleColorClass="text-sky-300"
        rightSlot={
          onUndo ? (
            <button
              type="button"
              data-testid="modal-undo-btn"
              aria-label={undoLabel ? `Undo ${undoLabel}` : 'Undo'}
              title={undoLabel ? `Undo: ${undoLabel}` : 'Undo last action'}
              onClick={onUndo}
              className="flex shrink-0 items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800 px-2.5 py-1.5 font-display text-[11px] font-bold uppercase tracking-wide text-zinc-200 hover:border-amber-400 hover:text-white"
            >
              <Undo2 className="h-3.5 w-3.5" />
              <span>Undo</span>
            </button>
          ) : undefined
        }
      >
        <CardGrid>
          {draftHand.map((id) => (
            <CardView
              key={id}
              card={getCardOrThrow(id)}
              fluid
              size="md"
              onInspect={onInspectCard}
              onClick={() =>
                onCommand({ type: 'SUBMIT_DRAFT', playerId: viewer.id, cardId: id })
              }
            />
          ))}
        </CardGrid>
      </CardGridModalShell>
    );
  }

  const totalCost = buyIds.length * 3;
  const queryState = viewToQueryState(view);
  const caps = getPaymentCapabilities(queryState, viewer.id, { cost: totalCost });
  const canAfford = totalCost <= caps.maxSpendable;
  const minHeat = Math.max(0, totalCost - viewer.stock.megacredits);
  const maxHeat = caps.canUseHeat ? Math.min(totalCost, viewer.stock.heat) : 0;
  const effectiveHeat = caps.canUseHeat
    ? Math.max(minHeat, Math.min(heatToSpend, maxHeat))
    : 0;

  return (
    <CardGridModalShell
      title={`Generation ${view.generation} · Buy Research Cards (${viewer.name})`}
      subtitle={`Select cards to buy into your hand for 3 M€ each (You have ${viewer.stock.megacredits} M€${caps.canUseHeat ? `, ${viewer.stock.heat} Heat` : ''}).`}
      rightSlot={
        <div className="flex items-center gap-2">
          <div className="font-display text-sm font-black text-emerald-300">
            Selected: {buyIds.length} ({totalCost} M€)
          </div>
          {onUndo && (
            <button
              type="button"
              data-testid="modal-undo-btn"
              aria-label={undoLabel ? `Undo ${undoLabel}` : 'Undo'}
              title={undoLabel ? `Undo: ${undoLabel}` : 'Undo last action'}
              onClick={onUndo}
              className="flex shrink-0 items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800 px-2.5 py-1.5 font-display text-[11px] font-bold uppercase tracking-wide text-zinc-200 hover:border-amber-400 hover:text-white"
            >
              <Undo2 className="h-3.5 w-3.5" />
              <span>Undo</span>
            </button>
          )}
        </div>
      }
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          {caps.canUseHeat && viewer.stock.heat > 0 && totalCost > 0 ? (
            <div className="flex items-center gap-2 rounded-lg border border-orange-500/40 bg-orange-950/40 px-2.5 py-1 text-xs font-bold text-orange-200">
              <span>Pay with Heat: {effectiveHeat}</span>
              <button
                type="button"
                disabled={effectiveHeat <= minHeat}
                onClick={() => setHeatToSpend(Math.max(minHeat, effectiveHeat - 1))}
                className="rounded border border-zinc-700 bg-zinc-800 px-2 py-0.5 disabled:opacity-40"
              >
                -
              </button>
              <button
                type="button"
                disabled={effectiveHeat >= maxHeat}
                onClick={() => setHeatToSpend(Math.min(maxHeat, effectiveHeat + 1))}
                className="rounded border border-zinc-700 bg-zinc-800 px-2 py-0.5 disabled:opacity-40"
              >
                +
              </button>
              <span className="text-[11px] font-normal text-zinc-300">
                ({totalCost - effectiveHeat} M€ + {effectiveHeat} Heat)
              </span>
            </div>
          ) : (
            <div />
          )}
          <button
            type="button"
            disabled={!canAfford}
            onClick={() =>
              onCommand({
                type: 'SUBMIT_RESEARCH_BUY',
                playerId: viewer.id,
                cardIds: buyIds,
                ...(totalCost > 0
                  ? {
                      payment: {
                        megacredits: totalCost - effectiveHeat,
                        heat: effectiveHeat,
                        steel: 0,
                        titanium: 0,
                        microbes: 0,
                      },
                    }
                  : {}),
              })
            }
            className="rounded-lg bg-amber-500 px-6 py-2 font-display text-sm font-black uppercase text-zinc-950 hover:bg-amber-400 disabled:opacity-40"
          >
            {buyIds.length === 0 ? 'Skip Buying (0 M€)' : `Buy ${buyIds.length} Card(s) (${totalCost} M€)`}
          </button>
        </div>
      }
    >
      <CardGrid>
        {offer.map((id) => {
          const selected = buyIds.includes(id);
          return (
            <CardView
              key={id}
              card={getCardOrThrow(id)}
              fluid
              size="md"
              selected={selected}
              onInspect={onInspectCard}
              onClick={() =>
                setBuyIds((prev) =>
                  prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
                )
              }
            />
          );
        })}
      </CardGrid>
    </CardGridModalShell>
  );
};

export const GameOverModal: React.FC<{
  view: PlayerView;
  onUndo?: () => void;
  undoLabel?: string | null;
  onLeaveToMenu: () => void;
}> = ({ view, onUndo, undoLabel, onLeaveToMenu }) => {
  if (view.phase !== 'GAME_OVER' || !view.finalScores) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-2 backdrop-blur-sm sm:p-4">
      <div className="thin-scroll max-h-[94dvh] w-full max-w-3xl overflow-y-auto overscroll-contain rounded-2xl border border-amber-400/50 bg-zinc-900 p-4 shadow-2xl sm:p-6">
        <div className="flex items-center justify-between border-b border-zinc-800 pb-4">
          <div className="flex items-center gap-3">
            <Trophy className="h-7 w-7 text-amber-400" />
            <div>
              <h2 className="font-display text-xl font-black text-amber-300">
                Terraforming Complete · Generation {view.generation}
              </h2>
              {view.options.soloMode && (
                <p className="text-sm font-bold text-emerald-300">
                  Solo Result:{' '}
                  {view.soloWon
                    ? 'VICTORY! Mars fully terraformed in time!'
                    : 'DEFEAT — Global parameters not maxed within generation limit.'}
                </p>
              )}
            </div>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-zinc-800 text-zinc-400">
                <th className="py-2">#</th>
                <th className="py-2">Player</th>
                <th className="py-2 text-right">TR</th>
                <th className="py-2 text-right">Milestones</th>
                <th className="py-2 text-right">Awards</th>
                <th className="py-2 text-right">Greeneries</th>
                <th className="py-2 text-right">Cities</th>
                <th className="py-2 text-right">Cards</th>
                <th className="py-2 text-right">M€</th>
                <th className="py-2 text-right text-amber-300">Total</th>
              </tr>
            </thead>
            <tbody>
              {view.finalScores.map((s) => (
                <tr key={s.playerId} className="border-b border-zinc-800/70">
                  <td className="py-2.5 font-display font-bold text-zinc-300">{s.rank}</td>
                  <td className="py-2.5 font-bold text-white">{s.name}</td>
                  <td className="py-2.5 text-right font-mono">{s.tr}</td>
                  <td className="py-2.5 text-right font-mono">{s.milestones}</td>
                  <td className="py-2.5 text-right font-mono">{s.awards}</td>
                  <td className="py-2.5 text-right font-mono">{s.greeneries}</td>
                  <td className="py-2.5 text-right font-mono">{s.cities}</td>
                  <td className="py-2.5 text-right font-mono">{s.cards}</td>
                  <td className="py-2.5 text-right font-mono text-zinc-400">{s.megacredits}</td>
                  <td className="py-2.5 text-right font-display text-base font-black text-amber-300">
                    {s.total}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="mt-5 flex items-center justify-end gap-2">
          {onUndo && (
            <button
              type="button"
              data-testid="modal-undo-btn"
              aria-label={undoLabel ? `Undo ${undoLabel}` : 'Undo'}
              title={undoLabel ? `Undo: ${undoLabel}` : 'Undo last action'}
              onClick={onUndo}
              className="flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800 px-4 py-2 font-display text-xs font-black uppercase text-zinc-200 hover:border-amber-400 hover:text-white"
            >
              <Undo2 className="h-3.5 w-3.5" />
              <span>Undo</span>
            </button>
          )}
          <button
            type="button"
            onClick={onLeaveToMenu}
            className="rounded-lg bg-amber-500 px-5 py-2 font-display text-xs font-black uppercase text-zinc-950 hover:bg-amber-400"
          >
            Back to Launchpad
          </button>
        </div>
      </div>
    </div>
  );
};
