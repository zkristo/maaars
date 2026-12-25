import React, { useEffect, useState } from 'react';
import { THARSIS_BOARD } from '@maaars/cards';
import { PlayerCommand, PlayerView } from '@maaars/engine';
import { Undo2 } from 'lucide-react';
export const RightContextRail: React.FC<{
  view: PlayerView;
  canAct: boolean;
  onUndo?: () => void;
  undoLabel?: string | null;
  onCommand: (cmd: PlayerCommand) => void;
}> = ({
  view,
  canAct,
  onUndo,
  undoLabel,
  onCommand,
}) => {
  const viewer = view.players.find((p) => p.id === view.viewerId);
  const prompt =
    view.pendingPrompt && view.pendingPrompt.playerId === view.viewerId
      ? view.pendingPrompt
      : null;

  const [sliderAmount, setSliderAmount] = useState<number>(1);

  useEffect(() => {
    if (prompt?.kind === 'selectAmount') {
      setSliderAmount(prompt.max);
    }
  }, [prompt?.id]);

  return (
    <div className="flex w-full flex-col gap-2.5">
      {/* 1. Active Pending Prompt */}
      {prompt && viewer && (
        <div className="rounded-lg border-2 border-amber-400 bg-amber-950/35 p-2.5 shadow-lg">
          <div className="flex items-start justify-between gap-2">
            <div className="text-xs font-extrabold text-amber-200">{prompt.title}</div>
            {onUndo && (
              <button
                type="button"
                data-testid="prompt-undo-btn"
                aria-label={undoLabel ? `Undo ${undoLabel}` : 'Undo'}
                title={undoLabel ? `Undo: ${undoLabel}` : 'Undo last action'}
                onClick={onUndo}
                className="flex shrink-0 items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2 py-0.5 font-display text-[10px] font-bold uppercase tracking-wide text-zinc-200 hover:border-amber-400 hover:text-white"
              >
                <Undo2 className="h-3 w-3" />
                <span>Undo</span>
              </button>
            )}
          </div>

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

      {/* 2. Final Greenery Prompt */}
      {!prompt && view.phase === 'FINAL_GREENERY_PHASE' && canAct && viewer && (
        <div className="rounded-lg border-2 border-emerald-500/70 bg-emerald-950/35 p-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="text-xs font-extrabold text-emerald-200">
              Final Greenery Conversions
            </div>
            {onUndo && (
              <button
                type="button"
                data-testid="prompt-undo-btn"
                aria-label={undoLabel ? `Undo ${undoLabel}` : 'Undo'}
                title={undoLabel ? `Undo: ${undoLabel}` : 'Undo last action'}
                onClick={onUndo}
                className="flex shrink-0 items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2 py-0.5 font-display text-[10px] font-bold uppercase tracking-wide text-zinc-200 hover:border-emerald-400 hover:text-white"
              >
                <Undo2 className="h-3 w-3" />
                <span>Undo</span>
              </button>
            )}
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
    </div>
  );
};
