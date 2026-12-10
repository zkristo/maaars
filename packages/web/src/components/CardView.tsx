import React, { useState } from 'react';
import { CardDef, Resource } from '@maaars/cards';
import { PlayerColor } from '@maaars/engine';
import { Maximize2 } from 'lucide-react';
import { PLAYER_COLOR_HEX, ResourceBadge, TagBadge } from './ResourceIcons';

export interface CardViewProps {
  card: CardDef;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  effectiveCost?: number;
  resourceCount?: number;
  actionUsed?: boolean;
  playerColor?: PlayerColor;
  selected?: boolean;
  lockedReason?: string;
  preferSchematic?: boolean;
  onClick?: () => void;
  onInspect?: (card: CardDef) => void;
}

const SIZE_CLASSES: Record<'xs' | 'sm' | 'md' | 'lg', { portrait: string; landscape: string }> = {
  xs: { portrait: 'w-24 h-[134px]', landscape: 'w-36 h-[100px]' },
  sm: { portrait: 'w-[126px] h-[176px]', landscape: 'w-[186px] h-[130px]' },
  md: { portrait: 'w-[156px] h-[218px]', landscape: 'w-[228px] h-[158px]' },
  lg: { portrait: 'w-[280px] h-[392px]', landscape: 'w-[370px] h-[258px]' },
};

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
      className={`relative flex h-full w-full flex-col rounded-[9px] bg-gradient-to-br p-[3px] shadow-md ${palette.rim}`}
    >
      <div className="tm-card-metal relative flex h-full w-full flex-col overflow-hidden rounded-[7px] border border-zinc-800 text-zinc-950">
        {/* Top bar */}
        <div className="flex items-center justify-between gap-1 bg-gradient-to-r from-zinc-300 via-zinc-100 to-zinc-400 px-1.5 py-1">
          <div className="flex items-center gap-1">
            {card.cost !== undefined && (
              <span className="tm-cost-octagon inline-flex h-5 w-5 items-center justify-center border border-amber-950 font-display text-[10px] font-black text-zinc-950">
                {card.cost}
              </span>
            )}
            {card.startingMegaCredits !== undefined && (
              <span className="rounded bg-amber-400 px-1 py-0.5 font-display text-[9px] font-black text-zinc-950">
                {card.startingMegaCredits} M€
              </span>
            )}
            {reqText && (
              <span className="rounded border border-amber-700 bg-amber-100/90 px-1 py-0.5 text-[8px] font-bold text-red-900">
                {reqText}
              </span>
            )}
          </div>
          <div className="flex items-center gap-0.5">
            {card.tags.map((t, i) => (
              <TagBadge key={`${t}-${i}`} tag={t} size={compact ? 14 : 16} />
            ))}
          </div>
        </div>

        {/* Title banner */}
        <div
          className={`flex items-center justify-between border-y border-zinc-800 bg-gradient-to-r px-1.5 py-0.5 ${palette.banner}`}
        >
          <span className="truncate font-display text-[9.5px] font-black uppercase tracking-wide text-zinc-950">
            {card.name}
          </span>
          {card.number && (
            <span className="ml-1 shrink-0 rounded bg-zinc-900/80 px-1 text-[7.5px] font-mono text-zinc-200">
              {card.number}
            </span>
          )}
        </div>

        {/* Blanked Art Window (only when not compact) */}
        {!compact && (
          <div className="mx-1.5 mt-1 h-9 shrink-0 rounded border border-zinc-600 bg-gradient-to-b from-zinc-800 to-zinc-900 shadow-inner" />
        )}

        {/* Production boxes + Rules text */}
        <div className="flex flex-1 flex-col items-center justify-center gap-1 px-1.5 py-1 text-center">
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
          <p className="font-card-serif line-clamp-4 text-[10px] leading-tight text-zinc-900">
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
  effectiveCost,
  resourceCount = 0,
  actionUsed = false,
  playerColor = 'blue',
  selected = false,
  lockedReason,
  preferSchematic = false,
  onClick,
  onInspect,
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const isCorp = card.type === 'corporation';
  const cls = isCorp ? SIZE_CLASSES[size].landscape : SIZE_CLASSES[size].portrait;
  const showSchematic = preferSchematic || imgFailed;
  const hasDiscount =
    effectiveCost !== undefined && card.cost !== undefined && effectiveCost !== card.cost;

  return (
    <div
      onClick={onClick}
      className={`group relative shrink-0 select-none rounded-[10px] transition-all duration-150 ${cls} ${
        onClick ? 'cursor-pointer' : ''
      } ${
        selected
          ? 'ring-2 ring-amber-400 shadow-[0_0_18px_rgba(245,158,11,0.45)] -translate-y-1'
          : 'hover:-translate-y-0.5'
      } ${lockedReason ? 'opacity-65 saturate-75' : ''}`}
      title={lockedReason ? `${card.name} — ${lockedReason}` : card.name}
    >
      {showSchematic ? (
        <SchematicCardFace card={card} compact={size === 'xs' || size === 'sm'} />
      ) : (
        <img
          src={size === 'lg' ? card.image.fullUrl : card.image.thumbUrl}
          alt={card.name}
          loading="lazy"
          onError={() => setImgFailed(true)}
          className="h-full w-full rounded-[9px] border border-zinc-700/80 bg-zinc-900 object-cover shadow-lg"
        />
      )}

      {/* Live Discounted Cost Badge */}
      {hasDiscount && (
        <div className="absolute -left-1.5 -top-1.5 z-10 flex items-center gap-0.5 rounded-md border border-emerald-300 bg-emerald-900/95 px-1.5 py-0.5 font-display text-[11px] font-black text-emerald-200 shadow-lg">
          <span className="text-[9px] line-through opacity-65">{card.cost}</span>
          <span>{effectiveCost}</span>
        </div>
      )}

      {/* Resource Cubes Stored on Card */}
      {card.resourceType && resourceCount > 0 && (
        <div className="absolute bottom-1.5 left-1.5 z-10 flex items-center gap-1 rounded-full border border-zinc-200/40 bg-zinc-950/90 px-1.5 py-0.5 shadow-lg">
          <ResourceBadge resource={card.resourceType} size={13} />
          <span className="font-display text-[10px] font-black text-amber-300">
            ×{resourceCount}
          </span>
        </div>
      )}

      {/* Player Ownership Cube on Tapped 1/Gen Action Card */}
      {actionUsed && (
        <div
          className="absolute right-1.5 top-1.5 z-10 flex items-center gap-1 rounded border border-white/70 bg-zinc-950/85 px-1.5 py-0.5 shadow-lg"
          title="Action used this generation"
        >
          <span
            className="inline-block h-2.5 w-2.5 rounded-[2px] border border-white/80"
            style={{ backgroundColor: PLAYER_COLOR_HEX[playerColor].bg }}
          />
          <span className="text-[8.5px] font-bold uppercase text-zinc-200">Used</span>
        </div>
      )}

      {/* Lock Reason Overlay */}
      {lockedReason && size !== 'lg' && (
        <div className="pointer-events-none absolute inset-x-1 bottom-1 z-10 truncate rounded bg-zinc-950/88 px-1.5 py-0.5 text-center text-[9px] font-semibold text-red-300 border border-red-500/40">
          {lockedReason}
        </div>
      )}

      {/* Inspect / Lightbox Button */}
      {onInspect && size !== 'lg' && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onInspect(card);
          }}
          className="absolute right-1 bottom-1 z-20 rounded bg-zinc-950/80 p-1 text-zinc-200 opacity-0 transition group-hover:opacity-100 hover:bg-amber-500 hover:text-zinc-950"
          title="Inspect card & JSON trigger rules"
        >
          <Maximize2 className="h-3 w-3" />
        </button>
      )}
    </div>
  );
};
