import React, { useEffect, useRef } from 'react';
import { getCardOrThrow } from '@maaars/cards';
import { PaymentSpec } from '@maaars/engine';
import { useHoldRepeatAction } from '../hooks/useHoldRepeatAction';
import {
  computePaidTotal,
  ResolvedPaymentContext,
  ThrownPaymentCube,
} from '../utils/paymentHelpers';
import { LANDSCAPE_TO_PORTRAIT_RATIO } from '../utils/physicalProportions';
import { RESOURCE_CUBE_STYLES } from './BoardCubes';
import { CardView } from './CardView';

export const CardPaymentOverlay: React.FC<{
  context: ResolvedPaymentContext;
  payment: PaymentSpec;
  thrownCubes?: ThrownPaymentCube[];
  swipeOffsetY?: number;
  isSwipingDown?: boolean;
  onReturnCube: (preferredCubeId?: string, isHoldTick?: boolean) => boolean;
  onAddMicrobe: () => boolean;
  onCancel: () => void;
}> = ({
  context,
  payment,
  thrownCubes = [],
  swipeOffsetY = 0,
  isSwipingDown = false,
  onReturnCube,
  onAddMicrobe,
  onCancel,
}) => {
  const { caps, cost } = context;
  const paidTotal = computePaidTotal(payment, caps);
  const remaining = Math.max(0, cost - paidTotal);

  const isLandscape =
    context.card?.type === 'corporation' || context.card?.type === 'prelude';

  const onCancelRef = useRef(onCancel);
  onCancelRef.current = onCancel;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCancelRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const { getHandlers: getCardReturnHandlers } = useHoldRepeatAction<string | undefined>({
    onStep: (preferredCubeId, meta) => onReturnCube(preferredCubeId, meta.isHoldTick),
  });
  const { getHandlers: getMicrobeHoldHandlers } = useHoldRepeatAction<void>({
    onStep: () => onAddMicrobe(),
  });

  const resolveCubeIdFromEvent = (e: { target: EventTarget | null }): string | undefined => {
    if (!(e.target instanceof Element)) return undefined;
    return e.target.closest<HTMLElement>('[data-cube-id]')?.dataset.cubeId;
  };

  const landingZoneClass = context.card
    ? isLandscape
      ? 'left-[12%] top-[20%] w-[76%] h-[60%]'
      : 'left-[10%] top-[16%] w-[80%] h-[58%]'
    : 'inset-[14%]';

  const hasPlacedPayment = thrownCubes.length > 0 || payment.microbes > 0;
  const hasMicrobeCard = Boolean(
    caps.availableMicrobes > 0 && caps.microbeValue > 0 && caps.microbeCardId,
  );
  const microbeCard = hasMicrobeCard && caps.microbeCardId ? getCardOrThrow(caps.microbeCardId) : null;
  const microbeEligible =
    hasMicrobeCard && payment.microbes < caps.availableMicrobes && remaining > 0;

  const renderThrownLandingZone = () => (
    <div
      data-testid="payment-card-landing-zone"
      className={`pointer-events-none absolute ${landingZoneClass} z-20`}
    >
      {thrownCubes.map((cube) => {
        const styleCfg = RESOURCE_CUBE_STYLES[cube.tier];
        return (
          <span
            key={cube.id}
            data-testid="thrown-payment-cube"
            data-cube-id={cube.id}
            data-cube-well={cube.well}
            data-cube-tier={cube.tier}
            data-cube-units={cube.units}
            title={`Tap or hold to return ${cube.units} ${cube.well}`}
            style={{
              left: `${cube.xPct}%`,
              top: `${cube.yPct}%`,
              width: `${(cube.radiusPct * 2 * (isLandscape ? LANDSCAPE_TO_PORTRAIT_RATIO : 1)).toFixed(2)}%`,
              aspectRatio: '1 / 1',
              background: styleCfg.background,
              boxShadow: `inset 0 0 0 0.75px ${styleCfg.edge}, inset 0 1px 1px rgba(255,255,255,0.75), inset -1px -1px 1px rgba(0,0,0,0.38), 0 3px 6px rgba(0,0,0,0.82)`,
              ['--cube-rot' as string]: `${cube.rotationDeg}deg`,
            }}
            className="tm-cube-toss pointer-events-auto absolute rounded-[3px] transition-transform hover:scale-110"
          />
        );
      })}
    </div>
  );

  return (
    <div
      data-testid="card-payment-overlay"
      role="dialog"
      aria-modal="false"
      aria-label={`Pay for ${context.title}`}
      onClick={onCancel}
      style={{
        transform: `translate3d(0, ${swipeOffsetY.toFixed(1)}px, 0)`,
        opacity: Math.max(0.25, 1 - swipeOffsetY / 260),
        transition: isSwipingDown
          ? 'none'
          : 'transform 240ms cubic-bezier(0.22, 1, 0.36, 1), opacity 200ms ease',
        touchAction: 'none',
      }}
      className="fixed inset-x-0 bottom-0 z-[36] flex h-[228px] sm:h-[260px] items-center justify-center gap-3 pb-2 pb-safe"
    >
      {microbeCard && (
        <div
          data-testid="payment-well-microbes"
          aria-label={`Spend 1 microbe from ${microbeCard.name}`}
          {...getMicrobeHoldHandlers(undefined)}
          className={`relative shrink-0 cursor-pointer rounded-[10px] transition ${
            microbeEligible
              ? 'ring-2 ring-amber-300/80 shadow-[0_10px_28px_rgba(0,0,0,0.85)]'
              : 'brightness-[0.35]'
          }`}
        >
          <CardView
            card={microbeCard}
            size="carousel"
            resourceCount={Math.max(0, caps.availableMicrobes - payment.microbes)}
          />
        </div>
      )}

      {context.card ? (
        <div
          data-testid="payment-card-surface"
          aria-label={
            hasPlacedPayment
              ? `Tap or hold ${context.title} to return cubes`
              : context.title
          }
          {...getCardReturnHandlers(resolveCubeIdFromEvent)}
          className="relative shrink-0 cursor-pointer -translate-y-1.5 scale-[1.03] rounded-[10px] ring-2 ring-amber-300/90 shadow-[0_14px_38px_rgba(0,0,0,0.92),0_0_24px_rgba(251,191,36,0.3)]"
        >
          <CardView
            card={context.card}
            size="carousel"
            showFullImage
            effectiveCost={context.baseCost !== null ? context.cost : undefined}
          />
          {renderThrownLandingZone()}
        </div>
      ) : (
        <div
          data-testid="payment-card-surface"
          aria-label={
            hasPlacedPayment
              ? `Tap or hold ${context.title} to return cubes`
              : context.title
          }
          {...getCardReturnHandlers(resolveCubeIdFromEvent)}
          className="tm-card-metal relative flex h-[180px] w-[144px] shrink-0 cursor-pointer -translate-y-1.5 scale-[1.03] flex-col items-center justify-between rounded-xl border-2 border-amber-300/90 p-3 text-center text-zinc-950 shadow-[0_14px_38px_rgba(0,0,0,0.92),0_0_24px_rgba(251,191,36,0.3)] sm:h-[204px] sm:w-[164px]"
        >
          <span className="tm-cost-octagon inline-flex h-8 w-8 items-center justify-center border border-amber-950 font-display text-sm font-black text-zinc-950 sm:h-9 sm:w-9 sm:text-base">
            {context.cost}
          </span>
          <h3 className="font-display text-xs font-black uppercase tracking-wide text-zinc-950 sm:text-sm">
            {context.standardProject ? context.standardProject.name : context.title}
          </h3>
          <div className="h-2" aria-hidden="true" />
          {renderThrownLandingZone()}
        </div>
      )}
    </div>
  );
};

export const CardPaymentMapOverlay = CardPaymentOverlay;
