import React, { useEffect, useRef } from 'react';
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
  onReturnCube: (preferredCubeId?: string) => boolean;
  onAddMicrobe: () => boolean;
  onCancel: () => void;
  onConfirm: () => void;
}> = ({
  context,
  payment,
  thrownCubes = [],
  swipeOffsetY = 0,
  isSwipingDown = false,
  onReturnCube,
  onAddMicrobe,
  onCancel,
  onConfirm,
}) => {
  const { caps, cost } = context;
  const paidTotal = computePaidTotal(payment, caps);
  const remaining = Math.max(0, cost - paidTotal);
  const overpay = Math.max(0, paidTotal - cost);
  const ready = paidTotal >= cost;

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
    onStep: (preferredCubeId) => onReturnCube(preferredCubeId),
  });
  const { getHandlers: getMicrobeHoldHandlers } = useHoldRepeatAction<void>({
    onStep: () => onAddMicrobe(),
  });

  const resolveCubeIdFromEvent = (e: { target: EventTarget | null }): string | undefined => {
    if (!(e.target instanceof Element)) return undefined;
    return e.target.closest<HTMLElement>('[data-cube-id]')?.dataset.cubeId;
  };

  const allocatedSummary: string[] = [];
  if (payment.megacredits > 0) allocatedSummary.push(`${payment.megacredits} M€`);
  if (payment.steel > 0) {
    allocatedSummary.push(`${payment.steel} Steel (${payment.steel * caps.steelValue} M€)`);
  }
  if (payment.titanium > 0) {
    allocatedSummary.push(
      `${payment.titanium} Titan (${payment.titanium * caps.titaniumValue} M€)`,
    );
  }
  if (payment.heat > 0) allocatedSummary.push(`${payment.heat} Heat`);
  if (payment.microbes > 0) {
    allocatedSummary.push(
      `${payment.microbes} Microbe (${payment.microbes * caps.microbeValue} M€)`,
    );
  }

  const landingZoneClass = context.card
    ? isLandscape
      ? 'left-[12%] top-[20%] w-[76%] h-[60%]'
      : 'left-[10%] top-[16%] w-[80%] h-[58%]'
    : 'inset-[14%]';

  const hasPlacedPayment = thrownCubes.length > 0 || payment.microbes > 0;
  const microbeEligible =
    caps.availableMicrobes > 0 &&
    caps.microbeValue > 0 &&
    payment.microbes < caps.availableMicrobes &&
    remaining > 0;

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
            title={`Tap or hold to return ${cube.units} ${cube.well} to mat`}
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
      style={{
        transform: `translate3d(0, ${swipeOffsetY.toFixed(1)}px, 0)`,
        opacity: Math.max(0.25, 1 - swipeOffsetY / 260),
        transition: isSwipingDown
          ? 'none'
          : 'transform 240ms cubic-bezier(0.22, 1, 0.36, 1), opacity 200ms ease',
        touchAction: 'none',
      }}
      className="fixed inset-x-0 bottom-0 z-[36] border-t border-amber-400/35 bg-gradient-to-t from-zinc-950 via-zinc-950/95 to-zinc-950/80 px-2 pb-2 pt-1.5 shadow-[0_-16px_40px_rgba(0,0,0,0.85)] backdrop-blur-md pb-safe sm:px-4 sm:pb-3"
    >
      <div className="mx-auto mb-1.5 h-1 w-10 rounded-full bg-zinc-500/70" aria-hidden="true" />

      <div className="mx-auto flex max-w-2xl items-center justify-center gap-2.5 sm:gap-5">
        {/* Bottom-Docked Card / Summary Surface (Tap or Hold to Return Cubes One by One) */}
        {context.card ? (
          <div
            data-testid="payment-card-surface"
            aria-label={
              hasPlacedPayment
                ? `Tap or hold ${context.title} to return cubes`
                : context.title
            }
            {...getCardReturnHandlers(resolveCubeIdFromEvent)}
            className={`relative shrink-0 cursor-pointer ${
              isLandscape ? 'w-[192px] sm:w-[224px]' : 'w-[136px] sm:w-[162px]'
            }`}
          >
            <CardView
              card={context.card}
              size="lg"
              showFullImage
              fluid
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
            className="tm-card-metal relative flex w-[148px] shrink-0 cursor-pointer flex-col justify-between rounded-xl border-2 border-amber-400/80 p-2.5 text-zinc-950 shadow-2xl sm:w-[172px] sm:p-3"
          >
            <div>
              <div className="flex items-center justify-between gap-1.5">
                <span className="tm-cost-octagon inline-flex h-7 w-7 items-center justify-center border border-amber-950 font-display text-xs font-black text-zinc-950 sm:h-8 sm:w-8 sm:text-sm">
                  {context.cost}
                </span>
                <span className="rounded bg-amber-900/15 px-1.5 py-0.5 font-display text-[8px] font-black uppercase text-amber-950 sm:text-[9px]">
                  {context.standardProject ? 'Standard Project' : context.subtitle}
                </span>
              </div>
              <h3 className="mt-1.5 font-display text-xs font-black uppercase tracking-wide text-zinc-950 sm:mt-2 sm:text-sm">
                {context.standardProject ? context.standardProject.name : context.title}
              </h3>
              <p className="mt-1 text-[10px] leading-snug text-zinc-800 sm:mt-1.5 sm:text-[11px]">
                {context.standardProject
                  ? context.standardProject.description
                  : context.summaryDescription ?? ''}
              </p>
            </div>
            {renderThrownLandingZone()}
          </div>
        )}

        {/* Payment Progress & Confirm / Cancel Controls */}
        <div className="flex min-w-[148px] max-w-[236px] flex-1 flex-col gap-1.5 rounded-xl border border-amber-400/50 bg-zinc-950/92 p-2.5 shadow-2xl sm:gap-2 sm:p-3">
          <div>
            <div className="text-[9px] font-bold uppercase tracking-wider text-zinc-400">
              {context.subtitle}
            </div>
            <div className="truncate font-display text-xs font-black text-amber-200 sm:text-sm">
              {context.title}
            </div>
          </div>

          <div className="rounded-lg border border-zinc-800 bg-zinc-900/90 px-2 py-1.5">
            <div className="flex items-baseline justify-between gap-1">
              <span className="text-[10px] font-semibold text-zinc-400">Paid</span>
              <span
                data-testid="payment-progress"
                className={`font-display text-sm font-black sm:text-base ${
                  ready ? 'text-emerald-300' : 'text-amber-300'
                }`}
              >
                {paidTotal} / {cost} M€
              </span>
            </div>
            <div className="mt-0.5 text-[10px] font-semibold">
              {remaining > 0 ? (
                <span className="text-amber-200/90">
                  {remaining} M€ left — tap/hold glowing wells above
                </span>
              ) : overpay > 0 ? (
                <span className="text-amber-300">Ready (+{overpay} M€ overpay)</span>
              ) : (
                <span className="text-emerald-300">Exact payment ready</span>
              )}
            </div>
          </div>

          {allocatedSummary.length > 0 && (
            <div
              data-testid="payment-allocated-summary"
              className="flex flex-wrap gap-1 text-[10px]"
            >
              {allocatedSummary.map((item) => (
                <span
                  key={item}
                  className="rounded border border-amber-500/40 bg-amber-950/50 px-1.5 py-0.5 font-semibold text-amber-200"
                >
                  {item}
                </span>
              ))}
            </div>
          )}

          {caps.availableMicrobes > 0 && caps.microbeValue > 0 && (
            <button
              type="button"
              data-testid="payment-well-microbes"
              {...getMicrobeHoldHandlers(undefined)}
              className={`rounded-lg border px-2 py-1 text-left text-[10px] font-bold transition ${
                microbeEligible
                  ? 'border-emerald-400 bg-emerald-950/60 text-emerald-200 ring-1 ring-emerald-400/70 hover:bg-emerald-900/60'
                  : 'border-emerald-800/60 bg-emerald-950/30 text-emerald-400/70'
              }`}
            >
              Microbes ({payment.microbes}/{caps.availableMicrobes}) · +1 ({caps.microbeValue} M€)
            </button>
          )}

          <div className="text-[9px] font-medium text-zinc-400">
            {hasPlacedPayment
              ? 'Tap/hold card to return · Swipe down to cancel'
              : 'Swipe down to cancel'}
          </div>

          <div className="flex flex-col gap-1.5 pt-0.5">
            <button
              type="button"
              data-testid="payment-confirm-btn"
              disabled={!ready}
              onClick={onConfirm}
              className="w-full rounded-lg bg-gradient-to-b from-amber-400 to-amber-600 py-1.5 font-display text-xs font-black uppercase text-zinc-950 shadow-lg hover:from-amber-300 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {context.actionLabel}
            </button>
            <button
              type="button"
              data-testid="payment-cancel-btn"
              onClick={onCancel}
              className="w-full rounded-lg border border-zinc-700 bg-zinc-900 py-1 text-[11px] font-bold text-zinc-200 hover:border-zinc-500"
            >
              Cancel
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export const CardPaymentMapOverlay = CardPaymentOverlay;
