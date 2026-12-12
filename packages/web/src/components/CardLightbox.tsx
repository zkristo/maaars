import React from 'react';
import { CardDef } from '@maaars/cards';
import { X } from 'lucide-react';
import { CardView } from './CardView';

const BUCKET_LABELS: Record<CardDef['bucket'], string> = {
  1: 'Bucket 1 · Pure Play & Math',
  2: 'Bucket 2 · One-Off + Prompt',
  3: 'Bucket 3 · Repeatable 1/Gen Action',
  4: 'Bucket 4 · Pulled Passive Modifier',
  5: 'Bucket 5 · Derived Event Observer (Trigger)',
  6: 'Bucket 6 · Bespoke Engine Hook',
};

export const CardLightbox: React.FC<{
  card: CardDef | null;
  resourceCount?: number;
  effectiveCost?: number;
  canUseAction?: boolean;
  onUseAction?: () => void;
  onClose: () => void;
}> = ({ card, resourceCount = 0, effectiveCost, canUseAction = false, onUseAction, onClose }) => {
  if (!card) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="thin-scroll flex max-h-[92dvh] w-full max-w-4xl flex-col overflow-y-auto rounded-xl border border-zinc-700 bg-zinc-900 shadow-2xl md:flex-row md:overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-col items-center justify-center gap-3 border-b border-zinc-800 bg-zinc-950/70 p-4 md:border-b-0 md:border-r md:p-6">
          <CardView
            card={card}
            size="lg"
            resourceCount={resourceCount}
            effectiveCost={effectiveCost}
          />
          {canUseAction && onUseAction && (
            <button
              type="button"
              onClick={() => {
                onUseAction();
                onClose();
              }}
              className="w-full rounded-md bg-sky-500 px-4 py-2 text-xs font-black uppercase text-zinc-950 shadow-lg hover:bg-sky-400"
            >
              Use Card Action ⚡
            </button>
          )}
        </div>

        <div className="flex min-w-0 flex-1 flex-col p-4 md:overflow-hidden md:p-5">
          <div className="flex items-start justify-between gap-4 border-b border-zinc-800 pb-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-lg font-bold text-amber-300">{card.name}</h2>
                {card.number && (
                  <span className="rounded bg-zinc-800 px-2 py-0.5 font-mono text-xs text-zinc-300">
                    #{card.number}
                  </span>
                )}
              </div>
              <div className="mt-1 flex flex-wrap gap-2 text-xs">
                <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 font-semibold text-amber-300 border border-amber-500/30">
                  {BUCKET_LABELS[card.bucket]}
                </span>
                <span className="rounded-full bg-zinc-800 px-2.5 py-0.5 uppercase text-zinc-300">
                  {card.set} · {card.type}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-zinc-700 p-1.5 text-zinc-400 hover:border-zinc-500 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <p className="mt-3 text-sm leading-relaxed text-zinc-200">{card.description}</p>

          <div className="mt-4 flex-1 overflow-hidden flex flex-col">
            <div className="mb-1.5 text-xs font-bold uppercase tracking-wider text-zinc-400">
              Data-Driven Card &amp; Trigger Definition (JSON)
            </div>
            <pre className="thin-scroll flex-1 overflow-auto rounded-lg border border-zinc-800 bg-zinc-950 p-3 font-mono text-xs text-sky-200">
              {JSON.stringify(
                {
                  id: card.id,
                  type: card.type,
                  tags: card.tags,
                  ...(card.requirements ? { requirements: card.requirements } : {}),
                  ...(card.onPlay ? { onPlay: card.onPlay } : {}),
                  ...(card.firstAction ? { firstAction: card.firstAction } : {}),
                  ...(card.action ? { action: card.action } : {}),
                  ...(card.modifiers ? { modifiers: card.modifiers } : {}),
                  ...(card.observers ? { observers: card.observers } : {}),
                  ...(card.vp !== undefined ? { vp: card.vp } : {}),
                  ...(card.bespoke ? { bespoke: card.bespoke } : {}),
                },
                null,
                2,
              )}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
};
