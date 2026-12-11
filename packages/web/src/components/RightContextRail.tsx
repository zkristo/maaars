import React, { useEffect, useState } from 'react';
import { CardDef, getCardOrThrow, THARSIS_BOARD } from '@maaars/cards';
import {
  buildDefaultPayment,
  canPlayProjectCard,
  checkRequirementSpec,
  getPaymentCapabilities,
  PaymentSpec,
  PlayerCommand,
  PlayerView,
} from '@maaars/engine';
import { viewToQueryState } from '../utils/viewHelpers';
import { ResourceBadge } from './ResourceIcons';

export const RightContextRail: React.FC<{
  view: PlayerView;
  inspectedPlayerId: string;
  selectedHandCardId: string | null;
  canAct: boolean;
  mode?: 'full' | 'sheet' | 'actionsOnly';
  onClearSelectedCard: () => void;
  onInspectCard: (card: CardDef) => void;
  onCommand: (cmd: PlayerCommand) => void;
}> = ({
  view,
  inspectedPlayerId,
  selectedHandCardId,
  canAct,
  mode = 'full',
  onClearSelectedCard,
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

  const selectedCard =
    selectedHandCardId && view.viewerPrivate?.hand.includes(selectedHandCardId)
      ? getCardOrThrow(selectedHandCardId)
      : null;

  const selectedCheck =
    selectedCard && viewer ? canPlayProjectCard(queryState, viewer.id, selectedCard) : null;

  const selectedCaps =
    selectedCard && viewer && selectedCheck
      ? getPaymentCapabilities(queryState, viewer.id, {
          cost: selectedCheck.effectiveCost,
          tags: selectedCard.tags,
          reserveHeat: selectedCard.id === 'local_heat_trapping' ? 5 : 0,
        })
      : null;

  const [payment, setPayment] = useState<PaymentSpec>({
    megacredits: 0,
    steel: 0,
    titanium: 0,
    heat: 0,
    microbes: 0,
  });
  const [pickedCards, setPickedCards] = useState<string[]>([]);
  const [sliderAmount, setSliderAmount] = useState<number>(1);

  useEffect(() => {
    if (selectedCard && viewer && selectedCheck) {
      setPayment(
        buildDefaultPayment(queryState, viewer.id, {
          cost: selectedCheck.effectiveCost,
          tags: selectedCard.tags,
          reserveHeat: selectedCard.id === 'local_heat_trapping' ? 5 : 0,
        }),
      );
    }
  }, [selectedHandCardId, view.generation, view.actionsTakenThisTurn, viewer?.stock.megacredits]);

  useEffect(() => {
    if (prompt?.kind === 'selectCard') {
      setPickedCards([]);
    } else if (prompt?.kind === 'selectAmount') {
      setSliderAmount(prompt.max);
    }
  }, [prompt?.id]);

  // Actionable cards in inspected player's tableau/corp
  const actionCards: CardDef[] = [];
  if (inspected.corporationId) {
    const corp = getCardOrThrow(inspected.corporationId);
    if (
      corp.bespoke === 'robinson_industries' ||
      corp.bespoke === 'unmi' ||
      corp.action
    ) {
      actionCards.push(corp);
    }
  }
  for (const id of inspected.tableau) {
    const c = getCardOrThrow(id);
    if (
      c.action ||
      c.bespoke === 'search_for_life' ||
      c.bespoke === 'power_infrastructure'
    ) {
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

  const paidTotal =
    selectedCaps
      ? payment.megacredits +
        payment.steel * selectedCaps.steelValue +
        payment.titanium * selectedCaps.titaniumValue +
        payment.heat +
        payment.microbes * selectedCaps.microbeValue
      : 0;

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

          {prompt.kind === 'selectCard' && (
            <div className="mt-2 flex flex-col gap-1.5">
              <div className="text-[10px] text-zinc-300">
                Select {prompt.minSelect === prompt.maxSelect ? prompt.minSelect : `${prompt.minSelect}–${prompt.maxSelect}`}
                {prompt.buyCost ? ` (${prompt.buyCost} M€ each)` : ''}
              </div>
              <div className="thin-scroll flex max-h-48 flex-col gap-1 overflow-y-auto">
                {prompt.candidateCardIds.map((rawId) => {
                  const isOwnedComposite = rawId.includes('::');
                  const [ownerId, cardId] = isOwnedComposite ? rawId.split('::') : [null, rawId];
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
              <button
                type="button"
                disabled={
                  pickedCards.length < prompt.minSelect ||
                  pickedCards.length > prompt.maxSelect
                }
                onClick={() =>
                  onCommand({
                    type: 'RESPOND_PROMPT',
                    playerId: viewer.id,
                    promptId: prompt.id,
                    cardIds: pickedCards,
                  })
                }
                className="rounded-md bg-amber-500 px-3 py-1.5 text-xs font-extrabold text-zinc-950 hover:bg-amber-400 disabled:opacity-40"
              >
                Confirm ({pickedCards.length})
              </button>
            </div>
          )}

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

      {/* 2. Smart Card Play & Payment Tray */}
      {showPromptAndPlay && !prompt && selectedCard && viewer && selectedCheck && selectedCaps && (
        <div className="rounded-lg border border-amber-500/60 bg-zinc-950/85 p-2.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-xs font-extrabold text-amber-300">{selectedCard.name}</div>
              <div className="text-[10px] text-zinc-400">
                Cost: <strong className="text-zinc-100">{selectedCheck.effectiveCost} M€</strong>
                {selectedCheck.effectiveCost !== selectedCard.cost
                  ? ` (was ${selectedCard.cost})`
                  : ''}
              </div>
            </div>
            <button
              type="button"
              onClick={onClearSelectedCard}
              className="rounded border border-zinc-700 px-2 py-0.5 text-[11px] font-semibold text-zinc-300 hover:border-zinc-500 hover:text-white"
            >
              Clear
            </button>
          </div>

          <p className="mt-1.5 text-[10.5px] leading-snug text-zinc-300">
            {selectedCard.description}
          </p>

          {!selectedCheck.ok ? (
            <div className="mt-2 rounded border border-red-500/40 bg-red-950/40 px-2 py-1 text-[11px] font-semibold text-red-200">
              {selectedCheck.reason}
            </div>
          ) : (
            <div className="mt-2 space-y-1.5">
              {/* Currency steppers */}
              {[
                {
                  key: 'megacredits' as const,
                  label: 'M€ (1)',
                  max: viewer.stock.megacredits,
                  enabled: true,
                },
                {
                  key: 'steel' as const,
                  label: `Steel (${selectedCaps.steelValue})`,
                  max: viewer.stock.steel,
                  enabled: selectedCaps.canUseSteel && viewer.stock.steel > 0,
                },
                {
                  key: 'titanium' as const,
                  label: `Titan (${selectedCaps.titaniumValue})`,
                  max: viewer.stock.titanium,
                  enabled: selectedCaps.canUseTitanium && viewer.stock.titanium > 0,
                },
                {
                  key: 'heat' as const,
                  label: 'Heat (1)',
                  max: viewer.stock.heat,
                  enabled: selectedCaps.canUseHeat && viewer.stock.heat > 0,
                },
                {
                  key: 'microbes' as const,
                  label: `Microbes (${selectedCaps.microbeValue})`,
                  max: selectedCaps.availableMicrobes,
                  enabled: selectedCaps.availableMicrobes > 0 && selectedCaps.microbeValue > 0,
                },
              ]
                .filter((row) => row.enabled)
                .map((row) => (
                  <div
                    key={row.key}
                    className="flex items-center justify-between rounded bg-zinc-900 px-2 py-1 text-[11px]"
                  >
                    <span className="flex items-center gap-1.5 text-zinc-200">
                      <ResourceBadge
                        resource={row.key === 'microbes' ? 'microbe' : row.key}
                        size={13}
                      />
                      {row.label}
                    </span>
                    <div className="flex items-center gap-1.5 font-mono">
                      <button
                        type="button"
                        onClick={() =>
                          setPayment((p) => ({
                            ...p,
                            [row.key]: Math.max(0, p[row.key] - 1),
                          }))
                        }
                        className="h-7 w-7 rounded bg-zinc-800 text-sm font-bold text-zinc-100 hover:bg-zinc-700 active:bg-amber-500 active:text-zinc-950"
                      >
                        -
                      </button>
                      <span className="w-6 text-center font-bold">{payment[row.key]}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setPayment((p) => ({
                            ...p,
                            [row.key]: Math.min(row.max, p[row.key] + 1),
                          }))
                        }
                        className="h-7 w-7 rounded bg-zinc-800 text-sm font-bold text-zinc-100 hover:bg-zinc-700 active:bg-amber-500 active:text-zinc-950"
                      >
                        +
                      </button>
                    </div>
                  </div>
                ))}

              <button
                type="button"
                disabled={
                  !canAct ||
                  view.phase !== 'ACTION_PHASE' ||
                  paidTotal < selectedCheck.effectiveCost
                }
                onClick={() => {
                  onCommand({
                    type: 'PLAY_CARD',
                    playerId: viewer.id,
                    cardId: selectedCard.id,
                    payment,
                  });
                  onClearSelectedCard();
                }}
                className="w-full rounded-md bg-gradient-to-b from-amber-400 to-amber-600 py-2 text-xs font-black text-zinc-950 shadow hover:from-amber-300 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Play Card ({paidTotal}/{selectedCheck.effectiveCost} M€)
              </button>
            </div>
          )}
        </div>
      )}

      {/* 3. Prelude Phase Quick Trigger when viewer has Preludes */}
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
                const reqOk = checkRequirementSpec(queryState, viewer.id, card.requirements, pid).ok;
                return (
                  <button
                    key={pid}
                    type="button"
                    disabled={!reqOk}
                    onClick={() =>
                      onCommand({ type: 'PLAY_PRELUDE', playerId: viewer.id, cardId: pid })
                    }
                    className="rounded-md border border-fuchsia-500/40 bg-zinc-900 px-2.5 py-1.5 text-left text-xs font-semibold text-zinc-100 hover:border-fuchsia-300 disabled:opacity-40"
                  >
                    <div>Play {card.name}</div>
                    <div className="text-[10px] font-normal text-zinc-400">{card.description}</div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

      {/* 4. Final Greenery Prompt */}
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

      {/* 5. Ready 1/Gen Blue & Corp Actions */}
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
              let canUse =
                isViewer && canAct && !prompt && view.phase === 'ACTION_PHASE' && !used;

              if (canUse && viewer) {
                if (card.bespoke === 'unmi') {
                  canUse = viewer.trRaisedThisGeneration && viewer.stock.megacredits >= 3;
                } else if (card.bespoke === 'robinson_industries') {
                  canUse = viewer.stock.megacredits >= 4;
                } else if (card.bespoke === 'power_infrastructure') {
                  canUse = viewer.stock.energy >= 1;
                } else if (card.bespoke === 'search_for_life') {
                  canUse =
                    checkRequirementSpec(queryState, viewer.id, card.requirements, card.id).ok &&
                    viewer.stock.megacredits >= 1;
                } else if (card.action) {
                  const reqOk = checkRequirementSpec(
                    queryState,
                    viewer.id,
                    card.action.requires,
                    card.id,
                  ).ok;
                  const selfResOk =
                    !card.action.cost?.removeResourceOnSelf ||
                    (viewer.cardResources[card.id] ?? 0) >= card.action.cost.removeResourceOnSelf;
                  const stockCost = card.action.cost?.stock ?? {};
                  const mcNeed = stockCost.megacredits ?? 0;
                  const otherResOk = Object.entries(stockCost).every(
                    ([k, v]) =>
                      k === 'megacredits' ||
                      v === undefined ||
                      viewer.stock[k as keyof typeof viewer.stock] >= v,
                  );
                  const mcOk =
                    mcNeed === 0 ||
                    getPaymentCapabilities(queryState, viewer.id, {
                      cost: mcNeed,
                      allowSteel: card.action.cost?.canUseSteel,
                      allowTitanium: card.action.cost?.canUseTitanium,
                    }).maxSpendable >= mcNeed;
                  canUse = reqOk && selfResOk && otherResOk && mcOk;
                }
              }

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
                        if (!viewer) return;
                        const mcNeed = card.action?.cost?.stock?.megacredits ?? 0;
                        onCommand({
                          type: 'USE_CARD_ACTION',
                          playerId: viewer.id,
                          cardId: card.id,
                          payment:
                            mcNeed > 0
                              ? buildDefaultPayment(queryState, viewer.id, {
                                  cost: mcNeed,
                                  allowSteel: card.action?.cost?.canUseSteel,
                                  allowTitanium: card.action?.cost?.canUseTitanium,
                                })
                              : undefined,
                        });
                      }}
                      className={`shrink-0 rounded px-3 py-1.5 text-[11px] font-extrabold transition ${
                        used
                          ? 'border border-zinc-700 bg-zinc-800 text-zinc-500'
                          : canUse
                            ? 'bg-sky-500 text-zinc-950 hover:bg-sky-400'
                            : 'border border-zinc-700 bg-zinc-900 text-zinc-500'
                      }`}
                    >
                      {used ? 'Used' : 'Tap'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
        </div>
      )}

      {/* 6. Active Observers & Modifiers Summary */}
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
