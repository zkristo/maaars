import React, { useEffect, useState } from 'react';
import { CardDef, getCardOrThrow, THARSIS_BOARD } from '@maaars/cards';
import {
  canPlayPreludeCard,
  getPaymentCapabilities,
  PlayerCommand,
  PlayerView,
} from '@maaars/engine';
import {
  buildCardActionCommand,
  canActivateCardAction,
  cardHasRepeatableAction,
  viewToQueryState,
} from '../utils/viewHelpers';

export const RightContextRail: React.FC<{
  view: PlayerView;
  inspectedPlayerId: string;
  canAct: boolean;
  mode?: 'full' | 'sheet' | 'actionsOnly';
  onInspectCard: (card: CardDef) => void;
  onCommand: (cmd: PlayerCommand) => void;
}> = ({
  view,
  inspectedPlayerId,
  canAct,
  mode = 'full',
  onInspectCard,
  onCommand,
}) => {
  const showPromptAndPlay = mode === 'full' || mode === 'sheet';
  const showActionsAndPassives = mode === 'full' || mode === 'actionsOnly';
  const queryState = viewToQueryState(view);
  const viewer = view.players.find((p) => p.id === view.viewerId);
  const inspected =
    view.players.find((p) => p.id === inspectedPlayerId) ?? viewer ?? view.players[0];

  const prompt =
    view.pendingPrompt && view.pendingPrompt.playerId === view.viewerId
      ? view.pendingPrompt
      : null;

  const [pickedCards, setPickedCards] = useState<string[]>([]);
  const [sliderAmount, setSliderAmount] = useState<number>(1);
  const [heatToSpend, setHeatToSpend] = useState<number>(0);
  const [preludeHeatMap, setPreludeHeatMap] = useState<Record<string, number>>({});

  useEffect(() => {
    if (prompt?.kind === 'selectCard') {
      setPickedCards([]);
      setHeatToSpend(0);
    } else if (prompt?.kind === 'selectAmount') {
      setSliderAmount(prompt.max);
    }
  }, [prompt?.id]);

  useEffect(() => {
    setPreludeHeatMap({});
  }, [view.phase, view.generation, viewer?.id]);

  // Actionable cards in inspected player's tableau/corp
  const actionCards: CardDef[] = [];
  if (inspected.corporationId) {
    const corp = getCardOrThrow(inspected.corporationId);
    if (cardHasRepeatableAction(corp)) {
      actionCards.push(corp);
    }
  }
  for (const id of inspected.tableau) {
    const c = getCardOrThrow(id);
    if (cardHasRepeatableAction(c)) {
      actionCards.push(c);
    }
  }

  // Active observers + modifiers for inspected player
  const passiveCards = [
    ...(inspected.corporationId ? [getCardOrThrow(inspected.corporationId)] : []),
    ...inspected.tableau.map(getCardOrThrow),
  ].filter(
    (c) => (c.observers && c.observers.length > 0) || (c.modifiers && c.modifiers.length > 0),
  );

  const content = (
    <>
      {/* 1. Active Pending Prompt */}
      {showPromptAndPlay && prompt && viewer && (
        <div className="rounded-lg border-2 border-amber-400 bg-amber-950/35 p-2.5 shadow-lg">
          <div className="text-xs font-extrabold text-amber-200">{prompt.title}</div>

          {prompt.kind === 'selectSpace' && (
            <p className="mt-1 text-[11px] text-amber-100/85">
              Click one of the {prompt.validSpaceIds.length} highlighted gold hexes on the Mars map.
            </p>
          )}

          {prompt.kind === 'chooseOption' && (
            <div className="mt-2 flex flex-col gap-1.5">
              {prompt.options.map((opt, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() =>
                    onCommand({
                      type: 'RESPOND_PROMPT',
                      playerId: viewer.id,
                      promptId: prompt.id,
                      optionIndex: idx,
                    })
                  }
                  className="rounded-md border border-amber-500/50 bg-zinc-900/90 px-2.5 py-1.5 text-left text-xs font-semibold text-zinc-100 hover:border-amber-300 hover:bg-amber-900/40"
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}

          {prompt.kind === 'selectOpponent' && (
            <div className="mt-2 flex flex-col gap-1.5">
              {prompt.candidates.map((cand) => (
                <button
                  key={cand.playerId}
                  type="button"
                  onClick={() =>
                    onCommand({
                      type: 'RESPOND_PROMPT',
                      playerId: viewer.id,
                      promptId: prompt.id,
                      targetPlayerId: cand.playerId,
                    })
                  }
                  className="flex justify-between rounded-md border border-red-500/40 bg-zinc-900 px-2.5 py-1.5 text-xs font-semibold text-zinc-100 hover:border-red-400"
                >
                  <span>{cand.name}</span>
                  <span className="font-mono text-red-300">({cand.currentAmount})</span>
                </button>
              ))}
              {prompt.optional && (
                <button
                  type="button"
                  onClick={() =>
                    onCommand({
                      type: 'RESPOND_PROMPT',
                      playerId: viewer.id,
                      promptId: prompt.id,
                    })
                  }
                  className="rounded-md border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-xs text-zinc-300 hover:border-zinc-500"
                >
                  Skip / Do Nothing
                </button>
              )}
            </div>
          )}

          {prompt.kind === 'selectCard' &&
            (() => {
              const buyCostEach = prompt.buyCost ?? 0;
              const totalBuyCost = pickedCards.length * buyCostEach;
              const buyCaps =
                totalBuyCost > 0
                  ? getPaymentCapabilities(queryState, viewer.id, { cost: totalBuyCost })
                  : null;
              const minHeat = buyCaps
                ? Math.max(0, totalBuyCost - viewer.stock.megacredits)
                : 0;
              const maxHeat =
                buyCaps && buyCaps.canUseHeat ? Math.min(totalBuyCost, viewer.stock.heat) : 0;
              const effectiveHeat =
                buyCaps && buyCaps.canUseHeat
                  ? Math.max(minHeat, Math.min(heatToSpend, maxHeat))
                  : 0;
              const canAffordBuy = !buyCaps || totalBuyCost <= buyCaps.maxSpendable;
              const buyValid =
                pickedCards.length >= prompt.minSelect &&
                pickedCards.length <= prompt.maxSelect &&
                canAffordBuy;

              return (
                <div className="mt-2 flex flex-col gap-1.5">
                  <div className="text-[10px] text-zinc-300">
                    Select{' '}
                    {prompt.minSelect === prompt.maxSelect
                      ? prompt.minSelect
                      : `${prompt.minSelect}–${prompt.maxSelect}`}
                    {prompt.buyCost ? ` (${prompt.buyCost} M€ each)` : ''}
                  </div>
                  <div className="thin-scroll flex max-h-48 flex-col gap-1 overflow-y-auto">
                    {prompt.candidateCardIds.map((rawId) => {
                      const isOwnedComposite = rawId.includes('::');
                      const [ownerId, cardId] = isOwnedComposite
                        ? rawId.split('::')
                        : [null, rawId];
                      const card = getCardOrThrow(cardId);
                      const ownerName = ownerId
                        ? view.players.find((p) => p.id === ownerId)?.name
                        : null;
                      const active = pickedCards.includes(rawId);

                      return (
                        <button
                          key={rawId}
                          type="button"
                          onClick={() => {
                            setPickedCards((prev) => {
                              if (prev.includes(rawId)) return prev.filter((x) => x !== rawId);
                              if (prompt.maxSelect === 1) return [rawId];
                              if (prev.length >= prompt.maxSelect) return prev;
                              return [...prev, rawId];
                            });
                          }}
                          className={`flex items-center justify-between rounded border px-2 py-1 text-left text-xs transition ${
                            active
                              ? 'border-emerald-400 bg-emerald-950/60 text-emerald-100'
                              : 'border-zinc-700 bg-zinc-900 text-zinc-200 hover:border-zinc-500'
                          }`}
                        >
                          <span className="truncate font-semibold">
                            {card.name}
                            {ownerName ? ` (${ownerName})` : ''}
                          </span>
                          {card.cost !== undefined && (
                            <span className="ml-1 font-mono text-[10px] text-amber-300">
                              {card.cost}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                  {buyCaps && buyCaps.canUseHeat && viewer.stock.heat > 0 && totalBuyCost > 0 && (
                    <div className="flex items-center justify-between rounded border border-orange-500/40 bg-orange-950/40 px-2 py-1 text-[10px] font-bold text-orange-200">
                      <span>Helion Heat ({effectiveHeat}/{totalBuyCost} M€)</span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={effectiveHeat <= minHeat}
                          onClick={() => setHeatToSpend(Math.max(minHeat, effectiveHeat - 1))}
                          className="rounded border border-zinc-700 bg-zinc-800 px-1.5 py-0.5 disabled:opacity-40"
                        >
                          -
                        </button>
                        <button
                          type="button"
                          disabled={effectiveHeat >= maxHeat}
                          onClick={() => setHeatToSpend(Math.min(maxHeat, effectiveHeat + 1))}
                          className="rounded border border-zinc-700 bg-zinc-800 px-1.5 py-0.5 disabled:opacity-40"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  )}
                  <button
                    type="button"
                    disabled={!buyValid}
                    onClick={() =>
                      onCommand({
                        type: 'RESPOND_PROMPT',
                        playerId: viewer.id,
                        promptId: prompt.id,
                        cardIds: pickedCards,
                        ...(totalBuyCost > 0
                          ? {
                              payment: {
                                megacredits: totalBuyCost - effectiveHeat,
                                heat: effectiveHeat,
                                steel: 0,
                                titanium: 0,
                                microbes: 0,
                              },
                            }
                          : {}),
                      })
                    }
                    className="rounded-md bg-amber-500 px-3 py-1.5 text-xs font-extrabold text-zinc-950 hover:bg-amber-400 disabled:opacity-40"
                  >
                    Confirm ({pickedCards.length})
                  </button>
                </div>
              );
            })()}

          {prompt.kind === 'selectAmount' && (
            <div className="mt-2 space-y-2">
              <div className="flex items-center justify-between text-xs font-bold">
                <span>Amount:</span>
                <span className="font-mono text-amber-300">{sliderAmount}</span>
              </div>
              <input
                type="range"
                min={prompt.min}
                max={prompt.max}
                value={sliderAmount}
                onChange={(e) => setSliderAmount(Number(e.target.value))}
                className="w-full accent-amber-400"
              />
              <button
                type="button"
                onClick={() =>
                  onCommand({
                    type: 'RESPOND_PROMPT',
                    playerId: viewer.id,
                    promptId: prompt.id,
                    amount: sliderAmount,
                  })
                }
                className="w-full rounded-md bg-amber-500 py-1.5 text-xs font-extrabold text-zinc-950 hover:bg-amber-400"
              >
                Convert {sliderAmount}
              </button>
            </div>
          )}

          {prompt.kind === 'fundFreeAward' && (
            <div className="mt-2 flex flex-col gap-1.5">
              {prompt.availableAwardIds.map((awId) => {
                const def = THARSIS_BOARD.awards.find((a) => a.id === awId);
                return (
                  <button
                    key={awId}
                    type="button"
                    onClick={() =>
                      onCommand({
                        type: 'RESPOND_PROMPT',
                        playerId: viewer.id,
                        promptId: prompt.id,
                        awardId: awId,
                      })
                    }
                    className="rounded-md border border-sky-500/40 bg-zinc-900 px-2.5 py-1.5 text-left text-xs font-semibold text-zinc-100 hover:border-sky-300"
                  >
                    Fund {def?.name ?? awId} (Free)
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 2. Prelude Phase Quick Trigger when viewer has Preludes */}
      {showPromptAndPlay &&
        !prompt &&
        view.phase === 'PRELUDE_PHASE' &&
        canAct &&
        viewer &&
        (view.viewerPrivate?.preludeHand.length ?? 0) > 0 && (
          <div className="rounded-lg border-2 border-fuchsia-500/70 bg-fuchsia-950/30 p-2.5">
            <div className="text-xs font-extrabold text-fuchsia-200">
              Prelude Phase · Play Your Preludes
            </div>
            <div className="mt-2 flex flex-col gap-1.5">
              {view.viewerPrivate!.preludeHand.map((pid) => {
                const card = getCardOrThrow(pid);
                const check = canPlayPreludeCard(queryState, viewer.id, card);
                const caps =
                  check.ok && check.mcCost > 0
                    ? getPaymentCapabilities(queryState, viewer.id, { cost: check.mcCost })
                    : null;
                const minHeat = caps
                  ? Math.max(0, check.mcCost - viewer.stock.megacredits)
                  : 0;
                const maxHeat =
                  caps && caps.canUseHeat ? Math.min(check.mcCost, viewer.stock.heat) : 0;
                const effectiveHeat =
                  caps && caps.canUseHeat
                    ? Math.max(minHeat, Math.min(preludeHeatMap[pid] ?? 0, maxHeat))
                    : 0;
                const showHeatStepper = Boolean(
                  check.ok && caps && caps.canUseHeat && viewer.stock.heat > 0 && check.mcCost > 0,
                );

                return (
                  <div
                    key={pid}
                    className={`flex flex-col gap-1 rounded-md border p-2 text-left text-xs font-semibold text-zinc-100 ${
                      check.ok
                        ? 'border-fuchsia-500/40 bg-zinc-900'
                        : 'border-amber-500/60 bg-amber-950/40'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() =>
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
                        })
                      }
                      className="w-full text-left hover:text-fuchsia-200"
                    >
                      <div>
                        {check.ok
                          ? `Play ${card.name}`
                          : `Cannot play ${card.name} — Discard (+15 M€)`}
                      </div>
                      <div className="text-[10px] font-normal text-zinc-400">
                        {check.ok ? card.description : check.reason ?? card.description}
                      </div>
                    </button>
                    {showHeatStepper && (
                      <div className="flex items-center justify-between rounded border border-orange-500/40 bg-orange-950/40 px-2 py-1 text-[10px] font-bold text-orange-200">
                        <span>
                          Pay: {check.mcCost - effectiveHeat} M€ + {effectiveHeat} Heat
                        </span>
                        <div className="flex items-center gap-1">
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
                            className="rounded border border-zinc-700 bg-zinc-800 px-1.5 py-0.5 disabled:opacity-40"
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
                            className="rounded border border-zinc-700 bg-zinc-800 px-1.5 py-0.5 disabled:opacity-40"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

      {/* 3. Final Greenery Prompt */}
      {showPromptAndPlay && !prompt && view.phase === 'FINAL_GREENERY_PHASE' && canAct && viewer && (
        <div className="rounded-lg border-2 border-emerald-500/70 bg-emerald-950/35 p-2.5">
          <div className="text-xs font-extrabold text-emerald-200">
            Final Greenery Conversions
          </div>
          <p className="mt-1 text-[11px] text-zinc-300">
            Convert remaining plants into greeneries (no O₂ / TR gain).
          </p>
          <div className="mt-2 flex gap-1.5">
            <button
              type="button"
              onClick={() =>
                onCommand({ type: 'FINAL_GREENERY_ACTION', playerId: viewer.id, convert: true })
              }
              className="flex-1 rounded bg-emerald-500 py-1.5 text-xs font-extrabold text-zinc-950 hover:bg-emerald-400"
            >
              Place Greenery
            </button>
            <button
              type="button"
              onClick={() =>
                onCommand({ type: 'FINAL_GREENERY_ACTION', playerId: viewer.id, convert: false })
              }
              className="rounded border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-semibold text-zinc-200 hover:border-zinc-500"
            >
              Skip
            </button>
          </div>
        </div>
      )}

      {/* 4. Ready 1/Gen Blue & Corp Actions (desktop inspector helper when mode='full') */}
      {showActionsAndPassives && (
        <div>
          <div className="mb-1.5 text-[10px] font-bold uppercase tracking-widest text-zinc-400">
            1/Gen Actions ({inspected.name})
          </div>
          {actionCards.length === 0 ? (
            <div className="rounded-lg border border-zinc-800 bg-zinc-950/50 px-2.5 py-2 text-[11px] text-zinc-500">
              No repeatable Blue or Corporation actions in play yet.
            </div>
          ) : (
            <div className="flex flex-col gap-1.5">
              {actionCards.map((card) => {
                const used = inspected.usedActionCardIds.includes(card.id);
                const isViewer = viewer?.id === inspected.id;
                const canUse = isViewer && canActivateCardAction(view, card, canAct);

                return (
                  <div
                    key={card.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-sky-700/40 bg-zinc-950/75 px-2.5 py-1.5"
                  >
                    <button
                      type="button"
                      onClick={() => onInspectCard(card)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="truncate text-xs font-bold text-sky-200 hover:underline">
                        {card.name}
                      </div>
                      <div className="truncate text-[10px] text-zinc-400">
                        {card.resourceType ? `Tokens: ${inspected.cardResources[card.id] ?? 0} · ` : ''}
                        {card.description}
                      </div>
                    </button>
                    {isViewer && (
                      <button
                        type="button"
                        disabled={!canUse}
                        onClick={() => {
                          const cmd = buildCardActionCommand(view, card);
                          if (cmd) onCommand(cmd);
                        }}
                        className={`shrink-0 rounded px-3 py-1.5 text-[11px] font-extrabold transition ${
                          used
                            ? 'border border-zinc-700 bg-zinc-800 text-zinc-500'
                            : canUse
                              ? 'bg-sky-500 text-zinc-950 hover:bg-sky-400'
                              : 'border border-zinc-700 bg-zinc-900 text-zinc-500'
                        }`}
                      >
                        {used ? 'Used' : 'Use'}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 5. Active Observers & Modifiers Summary */}
      {showActionsAndPassives && passiveCards.length > 0 && (
        <div>
          <div className="mb-1 text-[10px] font-bold uppercase tracking-widest text-zinc-400">
            Active Triggers &amp; Modifiers
          </div>
          <div className="flex flex-wrap gap-1">
            {passiveCards.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => onInspectCard(c)}
                className="rounded border border-zinc-700 bg-zinc-950 px-1.5 py-0.5 text-[10px] font-semibold text-zinc-300 hover:border-amber-400"
              >
                {c.name}
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  );

  if (mode !== 'full') {
    return <div className="flex w-full flex-col gap-2.5">{content}</div>;
  }

  return (
    <aside className="thin-scroll flex w-full shrink-0 flex-col gap-2.5 overflow-y-auto rounded-xl border border-zinc-800 bg-zinc-900/90 p-2.5 lg:w-64">
      {content}
    </aside>
  );
};
