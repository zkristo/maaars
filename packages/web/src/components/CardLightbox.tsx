import React, { useEffect } from 'react';
import { CardDef } from '@maaars/cards';
import { PlayerColor } from '@maaars/engine';
import { CardView } from './CardView';

export const CardLightbox: React.FC<{
  card: CardDef | null;
  resourceCount?: number;
  effectiveCost?: number;
  actionUsed?: boolean;
  playerColor?: PlayerColor;
  canUseAction?: boolean;
  onUseAction?: () => void;
  onClose: () => void;
}> = ({
  card,
  resourceCount = 0,
  effectiveCost,
  actionUsed = false,
  playerColor = 'yellow',
  canUseAction = false,
  onUseAction,
  onClose,
}) => {
  useEffect(() => {
    if (!card) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [card, onClose]);

  if (!card) return null;

  const isLandscape = card.type === 'corporation' || card.type === 'prelude';

  return (
    <div
      data-testid="card-lightbox"
      role="dialog"
      aria-modal="true"
      aria-label={card.name}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-black/65 p-4 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        style={{
          width: isLandscape
            ? 'min(92vw, 480px, calc(76dvh * 1.4))'
            : 'min(86vw, 380px, calc(80dvh * 0.714))',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <CardView
          card={card}
          size="lg"
          showFullImage
          fluid
          resourceCount={resourceCount}
          effectiveCost={effectiveCost}
          actionUsed={actionUsed}
          playerColor={playerColor}
        />
      </div>

      {canUseAction && onUseAction && !actionUsed && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onUseAction();
            onClose();
          }}
          className="rounded-lg bg-sky-500 px-5 py-2 text-xs font-black uppercase text-zinc-950 shadow-2xl hover:bg-sky-400"
        >
          Use Action ⚡
        </button>
      )}
    </div>
  );
};
