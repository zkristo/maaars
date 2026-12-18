import React from 'react';
import { PaymentSpec } from '@maaars/engine';
import {
  computePaidTotal,
  ResolvedPaymentContext,
  ThrownPaymentCube,
} from '../utils/paymentHelpers';
import { LANDSCAPE_TO_PORTRAIT_RATIO } from '../utils/physicalProportions';
import { RESOURCE_CUBE_STYLES } from './BoardCubes';
import { CardView } from './CardView';

export const CardPaymentMapOverlay: React.FC<{
  context: ResolvedPaymentContext;
  payment: PaymentSpec;
  thrownCubes?: ThrownPaymentCube[];
  onReturnThrownCube?: (cubeId: string) => void;
  onChangeMicrobes: (next: number) => void;
  onCancel: () => void;
  onConfirm: () => void;
}> = ({
  context,
  payment,
  thrownCubes = [],
  onReturnThrownCube,
  onChangeMicrobes,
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

  const renderThrownLandingZone = () => (
    <div
      data-testid="payment-card-landing-zone"
      className={`pointer-events-none absolute ${landingZoneClass} z-20`}
    >
      {thrownCubes.map((cube) => {
        const styleCfg = RESOURCE_CUBE_STYLES[cube.tier];
        return (
          <button
            key={cube.id}
            type="button"
            data-testid="thrown-payment-cube"
            data-cube-well={cube.well}
            data-cube-tier={cube.tier}
            data-cube-units={cube.units}
            aria-label={`Return ${cube.units} ${cube.well} cube to mat`}
            title={`Tap to return ${cube.units} ${cube.well} to mat`}
            onClick={(e) => {
              e.stopPropagation();
              onReturnThrownCube?.(cube.id);
            }}
            style={{
              left: `${cube.xPct}%`,
              top: `${cube.yPct}%`,
              width: `${(cube.radiusPct * 2 * (isLandscape ? LANDSCAPE_TO_PORTRAIT_RATIO : 1)).toFixed(2)}%`,
              aspectRatio: '1 / 1',
              background: styleCfg.background,
              boxShadow: `inset 0 0 0 0.75px ${styleCfg.edge}, inset 0 1px 1px rgba(255,255,255,0.75), inset -1px -1px 1px rgba(0,0,0,0.38), 0 3px 6px rgba(0,0,0,0.82)`,
              ['--cube-rot' as string]: `${cube.rotationDeg}deg`,
            }}
            className="tm-cube-toss pointer-events-auto absolute cursor-pointer rounded-[3px] transition-transform hover:scale-110 focus:outline-none focus:ring-2 focus:ring-white"
          />
        );
      })}
    </div>
  );

  return (
    <div
      data-testid="card-payment-map-overlay"
      role="dialog"
      aria-modal="false"
      aria-label={`Pay for ${context.title}`}
      onClick={onCancel}
      className="absolute inset-0 z-30 flex items-center justify-center bg-black/55 p-2 backdrop-blur-[1.5px] sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-full w-full max-w-xl items-center justify-center gap-2.5 sm:gap-5"
      >
        {/* Full-Res Card Preview (or Standard Project Summary) over Map + Thrown Cubes Landing Zone */}
        {context.card ? (
          <div
            style={{
              width: isLandscape
                ? 'min(48%, 270px)'
                : 'min(45%, 205px, calc(100% * 0.7))',
            }}
            className="relative shrink-0"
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
          <div className="tm-card-metal relative flex w-[45%] max-w-[205px] shrink-0 flex-col justify-between rounded-xl border-2 border-amber-400/80 p-3 text-zinc-950 shadow-2xl">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="tm-cost-octagon inline-flex h-8 w-8 items-center justify-center border border-amber-950 font-display text-sm font-black text-zinc-950">
                  {context.cost}
                </span>
                <span className="rounded bg-amber-900/15 px-1.5 py-0.5 font-display text-[9px] font-black uppercase text-amber-950">
                  {context.standardProject ? 'Standard Project' : context.subtitle}
                </span>
              </div>
              <h3 className="mt-2 font-display text-sm font-black uppercase tracking-wide text-zinc-950">
                {context.standardProject ? context.standardProject.name : context.title}
              </h3>
              <p className="mt-1.5 text-[11px] leading-snug text-zinc-800">
                {context.standardProject
                  ? context.standardProject.description
                  : context.summaryDescription ?? ''}
              </p>
            </div>
            {renderThrownLandingZone()}
          </div>
        )}

        {/* Resource Allocation & Confirm Controls */}
        <div className="flex min-w-[140px] max-w-[210px] flex-1 flex-col gap-2 rounded-xl border border-amber-400/60 bg-zinc-950/92 p-2.5 shadow-2xl sm:p-3">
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
                <span className="text-amber-200/90">{remaining} M€ left — tap wells below</span>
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
            <div className="rounded-lg border border-emerald-500/40 bg-emerald-950/40 px-2 py-1">
              <div className="flex items-center justify-between text-[10px] font-bold text-emerald-200">
                <span>Microbes ({caps.microbeValue} M€)</span>
                <span className="font-mono">
                  {payment.microbes}/{caps.availableMicrobes}
                </span>
              </div>
              <div className="mt-1 flex gap-1">
                <button
                  type="button"
                  disabled={payment.microbes >= caps.availableMicrobes || remaining <= 0}
                  onClick={() =>
                    onChangeMicrobes(Math.min(caps.availableMicrobes, payment.microbes + 1))
                  }
                  className="rounded bg-emerald-600/80 px-1.5 py-0.5 text-[10px] font-bold text-white disabled:opacity-40"
                >
                  +1
                </button>
                <button
                  type="button"
                  disabled={payment.microbes === 0}
                  onClick={() => onChangeMicrobes(0)}
                  className="rounded border border-zinc-700 bg-zinc-800 px-1.5 py-0.5 text-[10px] font-bold text-zinc-200 disabled:opacity-40"
                >
                  Reset
                </button>
              </div>
            </div>
          )}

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
