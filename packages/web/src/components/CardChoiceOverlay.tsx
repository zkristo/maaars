import React, { useEffect } from 'react';
import { CardDef } from '@maaars/cards';
import { PlayerColor } from '@maaars/engine';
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
 * is directly interactive on the card scan itself (available zones stay bright;
 * unavailable zones are darkened and disabled).
 */
export const CardChoiceOverlay: React.FC<{
  card: CardDef;
  title: string;
  options: CardHotzoneChoiceOption[];
  resourceCount?: number;
  actionUsed?: boolean;
  playerColor?: PlayerColor;
  onCancel?: () => void;
}> = ({
  card,
  title,
  options,
  resourceCount = 0,
  actionUsed = false,
  playerColor = 'yellow',
  onCancel,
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/78 p-4 backdrop-blur-md"
    >
      <div
        onClick={(e) => e.stopPropagation()}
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
              className={`absolute z-20 rounded-lg border-2 border-transparent transition ${
                available
                  ? 'cursor-pointer bg-transparent hover:bg-white/10 focus:outline-none'
                  : 'cursor-not-allowed bg-black/68'
              }`}
            >
              <span className="sr-only">{label}</span>
            </button>
          );
        })}
      </div>

    </div>
  );
};

/**
 * Darkens the Mars map and highlights the active card/corporation while leaving
 * the Player Mat below un-darkened on eligible wells or production tracks only.
 */
export const CardMatChoiceMapOverlay: React.FC<{
  card: CardDef;
  title: string;
  resourceCount?: number;
  actionUsed?: boolean;
  playerColor?: PlayerColor;
  onCancel?: () => void;
}> = ({
  card,
  title,
  resourceCount = 0,
  actionUsed = false,
  playerColor = 'yellow',
  onCancel,
}) => {
  const isLandscape = card.type === 'corporation' || card.type === 'prelude';

  return (
    <div
      data-testid="card-mat-choice-overlay"
      role="dialog"
      aria-modal="false"
      aria-label={title}
      onClick={onCancel}
      className="absolute inset-0 z-30 flex items-center justify-center bg-black/68 p-3 backdrop-blur-[1.5px]"
    >
      <div
        onClick={(e) => {
          e.stopPropagation();
          onCancel?.();
        }}
        style={{
          width: isLandscape
            ? 'min(62%, 320px)'
            : 'min(52%, 230px, calc(100% * 0.7))',
        }}
        className={`shrink-0 ${onCancel ? 'cursor-pointer' : ''}`}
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

    </div>
  );
};
