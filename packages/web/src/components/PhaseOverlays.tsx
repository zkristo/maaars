import React, { useEffect, useState } from 'react';
import { CardDef, getCardOrThrow } from '@maaars/cards';
import { PlayerCommand, PlayerView } from '@maaars/engine';
import { Trophy } from 'lucide-react';
import { CardView } from './CardView';

export const SetupModal: React.FC<{
  view: PlayerView;
  onInspectCard: (card: CardDef) => void;
  onCommand: (cmd: PlayerCommand) => void;
}> = ({ view, onInspectCard, onCommand }) => {
  const viewer = view.players.find((p) => p.id === view.viewerId);
  const offer = view.viewerPrivate?.setupOffer;

  const [corpId, setCorpId] = useState<string>(offer?.corporationIds[0] ?? '');
  const [preludeIds, setPreludeIds] = useState<string[]>([]);
  const [keepIds, setKeepIds] = useState<string[]>([]);

  useEffect(() => {
    setCorpId(offer?.corporationIds[0] ?? '');
    setPreludeIds(offer?.preludeIds.slice(0, 2) ?? []);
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

  const corp = getCardOrThrow(corpId);
  const isBeginner = corp.id === 'beginner_corporation';
  const startingMc = corp.startingMegaCredits ?? 0;
  const projectCost = isBeginner ? 0 : keepIds.length * 3;
  const remainingMc = startingMc - projectCost;
  const validPreludes = !view.options.prelude || preludeIds.length === 2;
  const canSubmit = Boolean(corpId) && remainingMc >= 0 && validPreludes;

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/80 p-2 backdrop-blur-sm sm:p-4">
      <div className="thin-scroll flex max-h-[94dvh] w-full max-w-5xl flex-col overflow-y-auto overscroll-contain rounded-2xl border border-amber-500/40 bg-zinc-900 p-3 shadow-2xl sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 pb-3">
          <div>
            <h2 className="font-display text-lg font-black uppercase tracking-wider text-amber-300">
              Corporation &amp; Initial Research · {viewer.name}
            </h2>
            <p className="text-xs text-zinc-400">
              Choose 1 Corporation{view.options.prelude ? ', 2 Preludes,' : ''} and Project cards to keep (3 M€ each, free for Beginner Corp).
            </p>
          </div>
          <div className="rounded-lg border border-amber-500/40 bg-zinc-950 px-3 py-1.5 text-right">
            <div className="text-[10px] uppercase text-zinc-400">Starting M€ After Buy</div>
            <div
              className={`font-display text-lg font-black ${
                remainingMc < 0 ? 'text-red-400' : 'text-emerald-300'
              }`}
            >
              {remainingMc} M€
            </div>
          </div>
        </div>

        {/* 1. Corporations */}
        <div className="mt-4">
          <div className="mb-2 text-xs font-bold uppercase tracking-wider text-zinc-300">
            1. Select Corporation
          </div>
          <div className="flex flex-wrap justify-center gap-3 sm:justify-start">
            {offer.corporationIds.map((id) => (
              <CardView
                key={id}
                card={getCardOrThrow(id)}
                size="md"
                selected={corpId === id}
                onClick={() => setCorpId(id)}
                onInspect={onInspectCard}
              />
            ))}
          </div>
        </div>

        {/* 2. Preludes */}
        {view.options.prelude && offer.preludeIds.length > 0 && (
          <div className="mt-5">
            <div className="mb-2 text-xs font-bold uppercase tracking-wider text-fuchsia-300">
              2. Select 2 Preludes ({preludeIds.length} / 2)
            </div>
            <div className="flex flex-wrap justify-center gap-3 sm:justify-start">
              {offer.preludeIds.map((id) => {
                const selected = preludeIds.includes(id);
                return (
                  <CardView
                    key={id}
                    card={getCardOrThrow(id)}
                    size="sm"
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
            </div>
          </div>
        )}

        {/* 3. Initial Project Cards */}
        <div className="mt-5">
          <div className="mb-2 text-xs font-bold uppercase tracking-wider text-sky-300">
            {view.options.prelude ? '3.' : '2.'} Select Project Cards to Keep (
            {isBeginner ? 'All 10 free!' : `${keepIds.length} kept · ${projectCost} M€`})
          </div>
          <div className="flex flex-wrap justify-center gap-2.5 sm:justify-start">
            {offer.projectIds.map((id) => {
              const selected = isBeginner || keepIds.includes(id);
              return (
                <CardView
                  key={id}
                  card={getCardOrThrow(id)}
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
          </div>
        </div>

        <div className="sticky bottom-0 -mx-3 -mb-3 mt-4 flex items-center justify-between gap-2 border-t border-zinc-800 bg-zinc-900/95 px-3 py-3 backdrop-blur sm:-mx-5 sm:-mb-5 sm:px-5">
          <div className="text-xs font-bold text-zinc-300">
            Remaining:{' '}
            <span
              className={`font-display font-black ${
                remainingMc < 0 ? 'text-red-400' : 'text-emerald-300'
              }`}
            >
              {remainingMc} M€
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
      </div>
    </div>
  );
};

export const ResearchModal: React.FC<{
  view: PlayerView;
  onInspectCard: (card: CardDef) => void;
  onCommand: (cmd: PlayerCommand) => void;
}> = ({ view, onInspectCard, onCommand }) => {
  const viewer = view.players.find((p) => p.id === view.viewerId);
  const draftHand = view.viewerPrivate?.draftHand ?? [];
  const offer = view.viewerPrivate?.researchOffer ?? [];
  const [buyIds, setBuyIds] = useState<string[]>([]);

  useEffect(() => {
    setBuyIds([]);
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
        </div>
      </div>
    );
  }

  if (isDrafting) {
    return (
      <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/80 p-2 backdrop-blur-sm sm:p-4">
        <div className="thin-scroll max-h-[94dvh] w-full max-w-4xl overflow-y-auto overscroll-contain rounded-2xl border border-sky-500/40 bg-zinc-900 p-3 shadow-2xl sm:p-5">
          <div className="border-b border-zinc-800 pb-3">
            <h2 className="font-display text-lg font-black text-sky-300">
              Generation {view.generation} · Research Draft ({viewer.name})
            </h2>
            <p className="text-xs text-zinc-400">
              Pick 1 card to keep; pass remaining {draftHand.length - 1} to the{' '}
              {view.generation % 2 === 0 ? 'left' : 'right'}.
            </p>
          </div>
          <div className="mt-4 flex flex-wrap justify-center gap-3">
            {draftHand.map((id) => (
              <CardView
                key={id}
                card={getCardOrThrow(id)}
                size="md"
                onInspect={onInspectCard}
                onClick={() =>
                  onCommand({ type: 'SUBMIT_DRAFT', playerId: viewer.id, cardId: id })
                }
              />
            ))}
          </div>
        </div>
      </div>
    );
  }

  const totalCost = buyIds.length * 3;
  const canAfford = totalCost <= viewer.stock.megacredits;

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/80 p-2 backdrop-blur-sm sm:p-4">
      <div className="thin-scroll max-h-[94dvh] w-full max-w-4xl overflow-y-auto overscroll-contain rounded-2xl border border-amber-500/40 bg-zinc-900 p-3 shadow-2xl sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 pb-3">
          <div>
            <h2 className="font-display text-lg font-black text-amber-300">
              Generation {view.generation} · Buy Research Cards ({viewer.name})
            </h2>
            <p className="text-xs text-zinc-400">
              Select cards to buy into your hand for 3 M€ each (You have {viewer.stock.megacredits} M€).
            </p>
          </div>
          <div className="font-display text-sm font-black text-emerald-300">
            Selected: {buyIds.length} ({totalCost} M€)
          </div>
        </div>

        <div className="mt-4 flex flex-wrap justify-center gap-3">
          {offer.map((id) => {
            const selected = buyIds.includes(id);
            return (
              <CardView
                key={id}
                card={getCardOrThrow(id)}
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
        </div>

        <div className="sticky bottom-0 -mx-3 -mb-3 mt-4 flex justify-end border-t border-zinc-800 bg-zinc-900/95 px-3 py-3 backdrop-blur sm:-mx-5 sm:-mb-5 sm:px-5">
          <button
            type="button"
            disabled={!canAfford}
            onClick={() =>
              onCommand({
                type: 'SUBMIT_RESEARCH_BUY',
                playerId: viewer.id,
                cardIds: buyIds,
              })
            }
            className="rounded-lg bg-amber-500 px-6 py-2 font-display text-sm font-black uppercase text-zinc-950 hover:bg-amber-400 disabled:opacity-40"
          >
            {buyIds.length === 0 ? 'Skip Buying (0 M€)' : `Buy ${buyIds.length} Card(s) (${totalCost} M€)`}
          </button>
        </div>
      </div>
    </div>
  );
};

export const GameOverModal: React.FC<{
  view: PlayerView;
  onLeaveToMenu: () => void;
}> = ({ view, onLeaveToMenu }) => {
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

        <div className="mt-5 flex justify-end">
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
