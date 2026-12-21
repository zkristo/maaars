import React, { useEffect, useState } from 'react';
import { CardDef, Resource } from '@maaars/cards';
import { PlayerColor } from '@maaars/engine';
import { Maximize2 } from 'lucide-react';
import { getCardRedArrowPos } from '../utils/cardLayoutGeometry';
import { CARD_LANDSCAPE_CUBE_CQW, CARD_PORTRAIT_CUBE_CQW } from '../utils/physicalProportions';
import { PlayerCube, ResourceCubeCluster } from './BoardCubes';
import { ResourceBadge, TagBadge } from './ResourceIcons';

export interface CardViewProps {
  card: CardDef;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'stack' | 'carousel';
  fluid?: boolean;
  showFullImage?: boolean;
  stacked?: boolean;
  coveredBelow?: boolean;
  effectiveCost?: number;
  resourceCount?: number;
  actionUsed?: boolean;
  highlightAction?: boolean;
  playerColor?: PlayerColor;
  selected?: boolean;
  lockedReason?: string;
  preferSchematic?: boolean;
  scoredVp?: number;
  onClick?: () => void;
  onInspect?: (card: CardDef) => void;
}

const SIZE_CLASSES: Record<
  'xs' | 'sm' | 'md' | 'lg' | 'stack' | 'carousel',
  { portrait: string; landscape: string }
> = {
  xs: { portrait: 'w-[96px] h-[134px]', landscape: 'w-[140px] h-[100px]' },
  sm: { portrait: 'w-[130px] h-[182px]', landscape: 'w-[182px] h-[130px]' },
  md: { portrait: 'w-[160px] h-[224px]', landscape: 'w-[224px] h-[160px]' },
  lg: {
    portrait: 'w-[240px] h-[336px] sm:w-[280px] sm:h-[392px]',
    landscape: 'w-[308px] h-[220px] sm:w-[378px] sm:h-[270px]',
  },
  stack: { portrait: 'w-[90px] h-[126px]', landscape: 'w-[126px] h-[90px]' },
  carousel: {
    portrait: 'w-[144px] h-[202px] sm:w-[164px] sm:h-[230px]',
    landscape: 'w-[196px] h-[140px] sm:w-[224px] sm:h-[160px]',
  },
};

const SMALL_SCAN_SPECS: Record<
  'xs' | 'sm' | 'md' | 'stack' | 'carousel',
  {
    portrait: { width: number; quality: number };
    landscape: { width: number; quality: number };
  }
> = {
  xs: { portrait: { width: 160, quality: 72 }, landscape: { width: 200, quality: 72 } },
  stack: { portrait: { width: 160, quality: 72 }, landscape: { width: 200, quality: 72 } },
  sm: { portrait: { width: 220, quality: 75 }, landscape: { width: 260, quality: 75 } },
  md: { portrait: { width: 260, quality: 78 }, landscape: { width: 320, quality: 78 } },
  carousel: { portrait: { width: 280, quality: 78 }, landscape: { width: 340, quality: 78 } },
};

/**
 * Build a crisp WebP proxy URL from a full-resolution card scan URL.
 */
export function buildWsrvCardUrl(fullUrl: string, width: number, quality = 86): string {
  const encoded = encodeURIComponent(fullUrl).replace(/'/g, '%27');
  return `https://wsrv.nl/?url=${encoded}&w=${width}&output=webp&q=${quality}`;
}

export function getFullCardImageUrl(card: CardDef): string {
  const isLandscape = card.type === 'corporation' || card.type === 'prelude';
  return buildWsrvCardUrl(card.image.fullUrl, isLandscape ? 1200 : 1000, 90);
}

export function getSmallCardImageUrl(
  card: CardDef,
  size: 'xs' | 'sm' | 'md' | 'lg' | 'stack' | 'carousel' = 'md',
): string {
  if (size === 'lg') return getFullCardImageUrl(card);
  const isLandscape = card.type === 'corporation' || card.type === 'prelude';
  const spec = isLandscape ? SMALL_SCAN_SPECS[size].landscape : SMALL_SCAN_SPECS[size].portrait;
  return buildWsrvCardUrl(card.image.fullUrl, spec.width, spec.quality);
}

const TYPE_RIBBON: Record<CardDef['type'], { rim: string; banner: string }> = {
  active: {
    rim: 'from-sky-500 to-blue-800',
    banner: 'from-blue-700 via-sky-400 to-blue-700',
  },
  automated: {
    rim: 'from-emerald-500 to-green-800',
    banner: 'from-green-700 via-emerald-400 to-green-700',
  },
  event: {
    rim: 'from-orange-500 to-red-800',
    banner: 'from-red-700 via-orange-400 to-red-700',
  },
  prelude: {
    rim: 'from-pink-500 to-fuchsia-800',
    banner: 'from-fuchsia-700 via-pink-400 to-fuchsia-700',
  },
  corporation: {
    rim: 'from-amber-400 to-yellow-700',
    banner: 'from-amber-600 via-yellow-300 to-amber-600',
  },
};

function formatReqSummary(card: CardDef): string | null {
  const r = card.requirements;
  if (!r) return null;
  const parts: string[] = [];
  if (r.tempMin !== undefined) parts.push(`${r.tempMin}°C+`);
  if (r.tempMax !== undefined) parts.push(`${r.tempMax}°C-`);
  if (r.oxygenMin !== undefined) parts.push(`${r.oxygenMin}% O₂+`);
  if (r.oxygenMax !== undefined) parts.push(`${r.oxygenMax}% O₂-`);
  if (r.oceansMin !== undefined) parts.push(`${r.oceansMin} 🌊+`);
  if (r.oceansMax !== undefined) parts.push(`${r.oceansMax} 🌊-`);
  if (r.citiesMin !== undefined) parts.push(`${r.citiesMin} 🏙`);
  if (r.greeneriesMin !== undefined) parts.push(`${r.greeneriesMin} 🌿`);
  if (r.tags) {
    for (const [k, v] of Object.entries(r.tags)) {
      if (v) parts.push(`${v} ${k}`);
    }
  }
  if (r.productionMin) {
    for (const [k, v] of Object.entries(r.productionMin)) {
      if (v) parts.push(`${v} ${k} prod`);
    }
  }
  return parts.length > 0 ? parts.join(' · ') : null;
}

const SchematicCardFace: React.FC<{ card: CardDef; compact?: boolean }> = ({ card, compact }) => {
  const palette = TYPE_RIBBON[card.type];
  const reqText = formatReqSummary(card);
  const prodOps = (card.onPlay ?? []).filter((e) => e.op === 'production');
  const vpLabel =
    card.vp === undefined
      ? null
      : typeof card.vp === 'number'
        ? String(card.vp)
        : card.vp.kind === 'perResourceOnSelf'
          ? card.vp.minResourcesForFlat
            ? `${card.vp.minResourcesForFlat.vp}*`
            : `${card.vp.multiplier}/${card.vp.divisor ?? 1}`
          : card.vp.kind === 'perTag'
            ? `1/${card.vp.divisor ?? 1} ${card.vp.tag}`
            : card.vp.kind === 'perCityInPlay'
              ? `1/${card.vp.divisor ?? 3} 🏙`
              : `1/${card.vp.tile}`;

  return (
    <div
      className={`relative flex h-full w-full flex-col rounded-[9px] bg-gradient-to-br p-[2px] shadow-md ${palette.rim}`}
    >
      <div className="tm-card-metal relative flex h-full w-full flex-col overflow-hidden rounded-[7px] border border-zinc-800 text-zinc-950">
        {/* Top bar (20px deterministic height for crisp stacked peeks) */}
        <div className="flex h-[20px] shrink-0 items-center justify-between gap-1 bg-gradient-to-r from-zinc-300 via-zinc-100 to-zinc-400 px-1">
          <div className="flex min-w-0 items-center gap-0.5">
            {card.cost !== undefined && (
              <span className="tm-cost-octagon inline-flex h-[16px] w-[16px] shrink-0 items-center justify-center border border-amber-950 font-display text-[9px] font-black text-zinc-950">
                {card.cost}
              </span>
            )}
            {card.type === 'prelude' && (
              <span className="shrink-0 rounded bg-fuchsia-700 px-1 py-[1px] font-display text-[7px] font-black uppercase leading-none text-white">
                PRELUDE
              </span>
            )}
            {card.startingMegaCredits !== undefined && (
              <span className="shrink-0 rounded bg-amber-400 px-1 py-[1px] font-display text-[8px] font-black leading-none text-zinc-950">
                {card.startingMegaCredits} M€
              </span>
            )}
            {reqText && (
              <span className="truncate rounded border border-amber-700 bg-amber-100/90 px-1 py-[1px] text-[7px] font-bold leading-none text-red-900">
                {reqText}
              </span>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-0.5">
            {card.tags.map((t, i) => (
              <TagBadge key={`${t}-${i}`} tag={t} size={14} />
            ))}
          </div>
        </div>

        {/* Title banner (16px deterministic height so stacked cards expose both tags & name) */}
        <div
          className={`flex h-[16px] shrink-0 items-center justify-between border-y border-zinc-800 bg-gradient-to-r px-1 ${palette.banner}`}
        >
          <span
            className={`truncate font-display font-black uppercase tracking-wide text-zinc-950 ${
              compact ? 'text-[8.5px]' : 'text-[9.5px]'
            }`}
          >
            {card.name}
          </span>
          {card.number && !compact && (
            <span className="ml-1 shrink-0 rounded bg-zinc-900/80 px-1 text-[7px] font-mono text-zinc-200">
              {card.number}
            </span>
          )}
        </div>

        {/* Production box, optional repeatable action indicator, and concise rules text */}
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-0.5 overflow-hidden px-1.5 py-1 text-center">
          {prodOps.length > 0 && (
            <div className="tm-prod-box inline-flex flex-wrap items-center justify-center gap-1 rounded px-1.5 py-0.5 text-[9px] font-bold text-white">
              {prodOps.flatMap((op, oi) =>
                op.op === 'production'
                  ? Object.entries(op.delta).map(([res, val]) => (
                      <span key={`${oi}-${res}`} className="inline-flex items-center gap-0.5">
                        <span>{val && val > 0 ? `+${val}` : val}</span>
                        <ResourceBadge resource={res as Resource} size={11} />
                      </span>
                    ))
                  : [],
              )}
            </div>
          )}
          {card.action && (
            <span className="rounded border border-sky-700/60 bg-sky-100/90 px-1 py-[1px] text-[7px] font-extrabold uppercase leading-none text-sky-950">
              Action →
            </span>
          )}
          <p
            className={`font-card-serif leading-tight text-zinc-900 ${
              compact ? 'line-clamp-4 text-[9px]' : 'line-clamp-5 text-[9.5px]'
            }`}
          >
            {card.description}
          </p>
        </div>

        {/* VP Medallion */}
        {vpLabel && (
          <div className="absolute bottom-1 right-1 flex h-6 min-w-6 items-center justify-center rounded-full border border-zinc-900 bg-gradient-to-br from-amber-300 via-amber-600 to-amber-900 px-1 font-display text-[9px] font-black text-white shadow">
            {vpLabel}
          </div>
        )}
      </div>
    </div>
  );
};

export const CardView: React.FC<CardViewProps> = ({
  card,
  size = 'md',
  fluid = false,
  showFullImage = false,
  stacked = false,
  coveredBelow = false,
  effectiveCost,
  resourceCount = 0,
  actionUsed = false,
  highlightAction = false,
  playerColor = 'yellow',
  selected = false,
  lockedReason,
  preferSchematic = false,
  scoredVp,
  onClick,
  onInspect,
}) => {
  const [imgStage, setImgStage] = useState<'wsrv' | 'direct' | 'schematic'>('wsrv');

  useEffect(() => {
    setImgStage('wsrv');
  }, [card.id]);

  const isLandscape = card.type === 'corporation' || card.type === 'prelude';
  const cls = fluid
    ? isLandscape
      ? 'w-full aspect-[7/5]'
      : 'w-full aspect-[5/7]'
    : isLandscape
      ? SIZE_CLASSES[size].landscape
      : SIZE_CLASSES[size].portrait;

  const showSchematic = preferSchematic || imgStage === 'schematic';
  const isFullInspect = size === 'lg' || showFullImage;
  const wsrvSrc = isFullInspect
    ? getFullCardImageUrl(card)
    : getSmallCardImageUrl(card, size);
  const imgLoading = isFullInspect || size === 'carousel' ? 'eager' : 'lazy';
  const hasDiscount =
    effectiveCost !== undefined && card.cost !== undefined && effectiveCost !== card.cost;

  const isTopPeekOnly = Boolean(stacked && coveredBelow);
  const useTopPeekForAction = Boolean(isTopPeekOnly && isLandscape);
  const redArrowPos = getCardRedArrowPos(card);
  const playerCubeCqw = isLandscape
    ? CARD_LANDSCAPE_CUBE_CQW.player
    : CARD_PORTRAIT_CUBE_CQW.player;

  const resourceStyle: React.CSSProperties = isTopPeekOnly
    ? {
        top: '3.5%',
        left: useTopPeekForAction && actionUsed ? '15%' : '4.5%',
        right: '4.5%',
      }
    : { bottom: '4%', left: '5%', right: '5%' };

  return (
    <div
      data-card-id={card.id}
      onClick={onClick}
      className={`group relative ${fluid ? '' : 'shrink-0'} select-none rounded-[10px] transition-all duration-150 ${cls} ${
        onClick ? 'cursor-pointer' : ''
      } ${
        selected
          ? 'ring-2 ring-amber-400 shadow-[0_0_18px_rgba(245,158,11,0.45)] -translate-y-1'
          : scoredVp !== undefined && scoredVp > 0
            ? 'ring-2 ring-amber-300/90 shadow-[0_0_14px_rgba(251,191,36,0.4)] hover:-translate-y-0.5'
            : scoredVp !== undefined && scoredVp < 0
              ? 'ring-2 ring-rose-400/90 shadow-[0_0_14px_rgba(244,63,94,0.38)] hover:-translate-y-0.5'
              : highlightAction
                ? 'ring-2 ring-sky-400/85 shadow-[0_0_14px_rgba(56,189,248,0.35)] hover:-translate-y-0.5'
                : 'hover:-translate-y-0.5'
      } ${scoredVp === 0 && stacked ? 'opacity-65' : ''}`}
      title={lockedReason ? `${card.name} — ${lockedReason}` : card.name}
    >
      {showSchematic ? (
        <SchematicCardFace
          card={card}
          compact={!fluid && (size === 'xs' || size === 'sm' || size === 'stack')}
        />
      ) : imgStage === 'wsrv' ? (
        <img
          src={wsrvSrc}
          alt={card.name}
          decoding="async"
          loading={imgLoading}
          onError={() => setImgStage('direct')}
          className={`h-full w-full rounded-[9px] border border-zinc-700/80 bg-zinc-900 ${
            isFullInspect ? 'object-contain shadow-2xl' : 'object-cover shadow-lg'
          }`}
        />
      ) : (
        <img
          src={card.image.fullUrl}
          alt={card.name}
          decoding="async"
          loading={imgLoading}
          onError={() => setImgStage('schematic')}
          className={`h-full w-full rounded-[9px] border border-zinc-700/80 bg-zinc-900 ${
            isFullInspect ? 'object-contain shadow-2xl' : 'object-cover shadow-lg'
          }`}
        />
      )}

      {/* Final Scoring VP Badge */}
      {scoredVp !== undefined && scoredVp !== 0 && (
        <div
          data-testid="card-scored-vp"
          className={`pointer-events-none absolute -right-1 -top-1 z-20 rounded-md border px-1.5 py-0.5 font-display text-[10px] font-black leading-none shadow-lg ${
            scoredVp > 0
              ? 'border-amber-200 bg-amber-500 text-zinc-950'
              : 'border-rose-200 bg-rose-700 text-white'
          }`}
        >
          {scoredVp > 0 ? `+${scoredVp} VP` : `${scoredVp} VP`}
        </div>
      )}

      {/* Live Discounted Cost Badge */}
      {!stacked && hasDiscount && (
        <div className="absolute -left-1.5 -top-1.5 z-10 flex items-center gap-0.5 rounded-md border border-emerald-300 bg-emerald-900/95 px-1.5 py-0.5 font-display text-[11px] font-black text-emerald-200 shadow-lg">
          <span className="text-[9px] line-through opacity-65">{card.cost}</span>
          <span>{effectiveCost}</span>
        </div>
      )}

      {/* Proportional Resource & Ownership Cube Layer (100cqw = card rendered width) */}
      {((card.resourceType && resourceCount > 0) || actionUsed) && (
        <div
          data-testid="card-cube-layer"
          data-player-cube-cqw={playerCubeCqw}
          style={{ containerType: 'inline-size' }}
          className="pointer-events-none absolute inset-0 z-10"
        >
          {card.resourceType && resourceCount > 0 && (
            <div
              data-testid="card-resource-cubes"
              title={`${resourceCount} ${card.resourceType}`}
              style={resourceStyle}
              className="pointer-events-none absolute z-10"
            >
              <ResourceCubeCluster
                amount={resourceCount}
                compact={isTopPeekOnly}
                sizeScale={isLandscape ? 'cardLandscape' : 'cardPortrait'}
              />
              <span className="sr-only">×{resourceCount}</span>
            </div>
          )}

          {actionUsed && (
            <div
              data-used-placement={useTopPeekForAction ? 'top-peek' : 'red-arrow'}
              style={
                useTopPeekForAction
                  ? { left: '4.5%', top: '3.5%' }
                  : {
                      left: `${redArrowPos.leftPct}%`,
                      top: `${redArrowPos.topPct}%`,
                      transform: 'translate(-50%, -50%)',
                    }
              }
              className="pointer-events-none absolute z-10"
              title="Action used this generation"
            >
              <PlayerCube
                color={playerColor}
                testId="card-used-cube"
                sizeClass=""
                style={{ width: `${playerCubeCqw}cqw`, height: `${playerCubeCqw}cqw` }}
              >
                <span className="sr-only">Used</span>
              </PlayerCube>
            </div>
          )}
        </div>
      )}

      {/* Lock Reason Overlay */}
      {lockedReason && size !== 'lg' && size !== 'carousel' && (
        <div className="pointer-events-none absolute inset-x-1 bottom-1 z-10 truncate rounded bg-zinc-950/88 px-1.5 py-0.5 text-center text-[9px] font-semibold text-red-300 border border-red-500/40">
          {lockedReason}
        </div>
      )}

      {/* Inspect / Lightbox Button */}
      {onInspect && size !== 'lg' && size !== 'carousel' && !stacked && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onInspect(card);
          }}
          className="absolute right-1 bottom-1 z-20 rounded bg-zinc-950/85 p-1.5 text-zinc-200 opacity-95 transition lg:opacity-0 lg:group-hover:opacity-100 hover:bg-amber-500 hover:text-zinc-950"
          title="Inspect full card"
        >
          <Maximize2 className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
};
