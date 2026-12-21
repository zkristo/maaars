import React, { useEffect } from 'react';
import { CardDef } from '@maaars/cards';
import { PlayerColor } from '@maaars/engine';
import { Undo2, X } from 'lucide-react';
import { getCardChoiceHotzones } from '../utils/cardLayoutGeometry';
import { CardView } from './CardView';

export interface CardHotzoneChoiceOption {
  sourceOptionIndex: number;
  label: string;
  available: boolean;
  onSelect: () => void;
}

/**
 * Fullscreen full-resolution card overlay where each printed `chooseOne` graphic
 * is directly interactive on the card scan itself (available zones glow; unavailable
 * zones render subtly dimmed and disabled).
 */
export const CardChoiceOverlay: React.FC<{
  card: CardDef;
  title: string;
  subtitle?: string;
  options: CardHotzoneChoiceOption[];
  resourceCount?: number;
  actionUsed?: boolean;
  playerColor?: PlayerColor;
  onCancel?: () => void;
  onUndo?: () => void;
  undoLabel?: string | null;
}> = ({
  card,
  title,
  subtitle = 'Tap your chosen option directly on the card',
  options,
  resourceCount = 0,
  actionUsed = false,
  playerColor = 'yellow',
  onCancel,
  onUndo,
  undoLabel,
}) => {
  useEffect(() => {
    if (!onCancel) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onCancel]);

  const hotzones = getCardChoiceHotzones(card.id) ?? [];
  const optionBySourceIndex = new Map<number, CardHotzoneChoiceOption>();
  for (const opt of options) {
    optionBySourceIndex.set(opt.sourceOptionIndex, opt);
  }
  const isLandscape = card.type === 'corporation' || card.type === 'prelude';

  return (
    <div
      data-testid="card-choice-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onCancel}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-black/78 p-4 backdrop-blur-md"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex flex-col items-center gap-3"
      >
        <div className="flex w-full max-w-sm items-center justify-between gap-2 rounded-xl border border-amber-400/50 bg-zinc-950/90 px-3 py-2 shadow-xl">
          <div className="min-w-0">
            <div className="truncate font-display text-xs font-black uppercase tracking-wide text-amber-300">
              {title}
            </div>
            <div className="truncate text-[11px] text-zinc-300">{subtitle}</div>
          </div>
          {onCancel ? (
            <button
              type="button"
              data-testid="card-choice-cancel-btn"
              aria-label="Cancel choice"
              onClick={onCancel}
              className="shrink-0 rounded-lg border border-zinc-700 bg-zinc-800 p-1.5 text-zinc-200 hover:border-amber-400 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          ) : onUndo ? (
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
          ) : null}
        </div>

        <div
          style={{
            width: isLandscape
              ? 'min(92vw, 480px, calc(74dvh * 1.4))'
              : 'min(86vw, 370px, calc(76dvh * 0.714))',
          }}
          className="relative"
        >
          <CardView
            card={card}
            size="lg"
            showFullImage
            fluid
            resourceCount={resourceCount}
            actionUsed={actionUsed}
            playerColor={playerColor}
          />

          {hotzones.map((zone) => {
            const matched = optionBySourceIndex.get(zone.sourceOptionIndex);
            const available = Boolean(matched?.available);
            const label = matched?.label ?? `Option ${zone.sourceOptionIndex + 1}`;
            return (
              <button
                key={zone.sourceOptionIndex}
                type="button"
                data-testid={`card-choice-zone-${zone.sourceOptionIndex}`}
                data-zone-available={available ? 'true' : 'false'}
                disabled={!available}
                aria-label={label}
                title={label}
                onClick={() => {
                  if (available) matched?.onSelect();
                }}
                style={{
                  left: `${zone.leftPct}%`,
                  top: `${zone.topPct}%`,
                  width: `${zone.widthPct}%`,
                  height: `${zone.heightPct}%`,
                }}
                className={`absolute z-20 rounded-lg border-2 transition ${
                  available
                    ? 'cursor-pointer border-amber-300 bg-amber-300/10 shadow-[0_0_18px_rgba(251,191,36,0.65)] hover:bg-amber-300/25 focus:outline-none focus:ring-2 focus:ring-white'
                    : 'cursor-not-allowed border-zinc-700/70 bg-black/55 opacity-80'
                }`}
              >
                <span className="sr-only">{label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

/**
 * Lightly darkens the Mars map and highlights the active card/corporation while leaving
 * the Player Mat below fully un-darkened so eligible wells or production tracks can be tapped.
 */
export const CardMatChoiceMapOverlay: React.FC<{
  card: CardDef;
  title: string;
  subtitle: string;
  resourceCount?: number;
  actionUsed?: boolean;
  playerColor?: PlayerColor;
  onCancel?: () => void;
  onUndo?: () => void;
  undoLabel?: string | null;
}> = ({
  card,
  title,
  subtitle,
  resourceCount = 0,
  actionUsed = false,
  playerColor = 'yellow',
  onCancel,
  onUndo,
  undoLabel,
}) => {
  const isLandscape = card.type === 'corporation' || card.type === 'prelude';

  return (
    <div
      data-testid="card-mat-choice-overlay"
      role="dialog"
      aria-modal="false"
      aria-label={title}
      onClick={onCancel}
      className="absolute inset-0 z-30 flex items-center justify-center bg-black/55 p-3 backdrop-blur-[1.5px]"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-full w-full max-w-lg items-center justify-center gap-3 sm:gap-5"
      >
        <div
          style={{
            width: isLandscape
              ? 'min(52%, 285px)'
              : 'min(46%, 210px, calc(100% * 0.7))',
          }}
          className="shrink-0"
        >
          <CardView
            card={card}
            size="lg"
            showFullImage
            fluid
            resourceCount={resourceCount}
            actionUsed={actionUsed}
            playerColor={playerColor}
          />
        </div>

        <div className="flex min-w-[140px] max-w-[220px] flex-1 flex-col gap-2 rounded-xl border border-amber-400/60 bg-zinc-950/92 p-3 shadow-2xl">
          <div className="font-display text-xs font-black uppercase tracking-wide text-amber-300 sm:text-sm">
            {title}
          </div>
          <p className="text-[11px] leading-snug text-zinc-200">{subtitle}</p>
          {onCancel ? (
            <button
              type="button"
              data-testid="mat-choice-cancel-btn"
              onClick={onCancel}
              className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-900 py-1 text-[11px] font-bold text-zinc-200 hover:border-zinc-500"
            >
              Cancel
            </button>
          ) : onUndo ? (
            <button
              type="button"
              data-testid="modal-undo-btn"
              aria-label={undoLabel ? `Undo ${undoLabel}` : 'Undo'}
              title={undoLabel ? `Undo: ${undoLabel}` : 'Undo last action'}
              onClick={onUndo}
              className="mt-1 flex w-full items-center justify-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 py-1 text-[11px] font-bold text-zinc-200 hover:border-amber-400 hover:text-white"
            >
              <Undo2 className="h-3.5 w-3.5" />
              <span>Undo</span>
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
};
