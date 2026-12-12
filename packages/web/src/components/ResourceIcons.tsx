import React from 'react';
import { CardResource, Resource, Tag } from '@maaars/cards';
import { PlayerColor } from '@maaars/engine';

export const PLAYER_COLOR_HEX: Record<
  PlayerColor | 'neutral',
  {
    bg: string;
    light: string;
    glass: string;
    edge: string;
    shadow: string;
    ring: string;
    label: string;
  }
> = {
  yellow: {
    bg: '#eab308',
    light: 'rgba(254, 240, 138, 0.88)',
    glass: 'rgba(250, 204, 21, 0.76)',
    edge: 'rgba(254, 249, 195, 0.92)',
    shadow: 'rgba(180, 83, 9, 0.86)',
    ring: '#fde047',
    label: 'Yellow',
  },
  red: {
    bg: '#ef4444',
    light: 'rgba(254, 202, 202, 0.88)',
    glass: 'rgba(239, 68, 68, 0.76)',
    edge: 'rgba(254, 226, 226, 0.92)',
    shadow: 'rgba(153, 27, 27, 0.86)',
    ring: '#fca5a5',
    label: 'Red',
  },
  blue: {
    bg: '#3b82f6',
    light: 'rgba(191, 219, 254, 0.88)',
    glass: 'rgba(59, 130, 246, 0.76)',
    edge: 'rgba(219, 234, 254, 0.92)',
    shadow: 'rgba(30, 58, 138, 0.86)',
    ring: '#93c5fd',
    label: 'Blue',
  },
  green: {
    bg: '#22c55e',
    light: 'rgba(187, 247, 208, 0.88)',
    glass: 'rgba(34, 197, 94, 0.76)',
    edge: 'rgba(220, 252, 231, 0.92)',
    shadow: 'rgba(20, 83, 45, 0.86)',
    ring: '#86efac',
    label: 'Green',
  },
  purple: {
    bg: '#a855f7',
    light: 'rgba(233, 213, 255, 0.88)',
    glass: 'rgba(168, 85, 247, 0.76)',
    edge: 'rgba(243, 232, 255, 0.92)',
    shadow: 'rgba(88, 28, 135, 0.86)',
    ring: '#d8b4fe',
    label: 'Purple',
  },
  neutral: {
    bg: '#94a3b8',
    light: 'rgba(241, 245, 249, 0.88)',
    glass: 'rgba(148, 163, 184, 0.76)',
    edge: 'rgba(241, 245, 249, 0.92)',
    shadow: 'rgba(51, 65, 85, 0.86)',
    ring: '#cbd5e1',
    label: 'Neutral',
  },
};

export const ResourceBadge: React.FC<{
  resource: Resource | CardResource | 'tr' | 'draw';
  size?: number;
}> = ({ resource, size = 18 }) => {
  switch (resource) {
    case 'megacredits':
      return (
        <span
          style={{ width: size, height: size, fontSize: Math.round(size * 0.5) }}
          className="inline-flex shrink-0 items-center justify-center rounded-[3px] border border-amber-900 bg-gradient-to-br from-yellow-300 to-amber-500 font-display font-black text-zinc-950 shadow-sm"
          title="MegaCredits (M€)"
        >
          M€
        </span>
      );
    case 'steel':
      return (
        <span
          style={{ width: size, height: size }}
          className="inline-flex shrink-0 items-center justify-center rounded-[3px] border border-amber-950 bg-gradient-to-br from-amber-700 to-stone-800 shadow-sm"
          title="Steel"
        >
          <svg viewBox="0 0 16 16" className="h-3/4 w-3/4">
            <path d="M3 12L7 3h2l4 9h-2l-1-2.5H6L5 12H3zm3.6-4.2h2.8L8 4.8 6.6 7.8z" fill="#fde68a" />
          </svg>
        </span>
      );
    case 'titanium':
      return (
        <span
          style={{ width: size, height: size }}
          className="inline-flex shrink-0 items-center justify-center rounded-[3px] border border-zinc-400 bg-gradient-to-br from-zinc-700 to-zinc-950 shadow-sm"
          title="Titanium"
        >
          <svg viewBox="0 0 16 16" className="h-3/4 w-3/4">
            <polygon points="8,1.5 9.8,6.2 14.5,8 9.8,9.8 8,14.5 6.2,9.8 1.5,8 6.2,6.2" fill="#facc15" />
          </svg>
        </span>
      );
    case 'plants':
      return (
        <span
          style={{ width: size, height: size }}
          className="inline-flex shrink-0 items-center justify-center rounded-[3px] border border-emerald-950 bg-gradient-to-br from-emerald-400 to-green-700 shadow-sm"
          title="Plants"
        >
          <svg viewBox="0 0 16 16" className="h-3/4 w-3/4">
            <path d="M3.5 12C3.5 6 8 4 12.5 4c0 5-2.5 8.5-8 8.5L3.5 12z" fill="#052e16" />
          </svg>
        </span>
      );
    case 'energy':
      return (
        <span
          style={{ width: size, height: size }}
          className="inline-flex shrink-0 items-center justify-center rounded-[3px] border border-purple-950 bg-gradient-to-br from-purple-500 to-violet-900 shadow-sm"
          title="Energy"
        >
          <svg viewBox="0 0 16 16" className="h-3/4 w-3/4">
            <polygon points="9.5,2 4.5,8.8 8,8.8 6.5,14 11.5,7.2 8,7.2" fill="#fff" />
          </svg>
        </span>
      );
    case 'heat':
      return (
        <span
          style={{ width: size, height: size }}
          className="inline-flex shrink-0 items-center justify-center rounded-[3px] border border-red-950 bg-gradient-to-br from-orange-500 to-red-700 shadow-sm"
          title="Heat"
        >
          <svg viewBox="0 0 16 16" className="h-3/4 w-3/4">
            <path d="M5 13V6M8 13V3.5M11 13V6" stroke="#fef08a" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
        </span>
      );
    case 'microbe':
      return (
        <span
          style={{ width: size, height: size }}
          className="inline-flex shrink-0 items-center justify-center rounded-[3px] border border-lime-900 bg-gradient-to-br from-lime-400 to-green-600 shadow-sm"
          title="Microbe"
        >
          <svg viewBox="0 0 16 16" className="h-3/4 w-3/4">
            <circle cx="6.5" cy="8.5" r="3" fill="#14532d" />
            <circle cx="10.5" cy="5.5" r="2" fill="#14532d" />
          </svg>
        </span>
      );
    case 'animal':
      return (
        <span
          style={{ width: size, height: size }}
          className="inline-flex shrink-0 items-center justify-center rounded-[3px] border border-green-950 bg-gradient-to-br from-emerald-500 to-green-800 shadow-sm"
          title="Animal"
        >
          <svg viewBox="0 0 16 16" className="h-3/4 w-3/4">
            <ellipse cx="8" cy="10" rx="3.4" ry="2.6" fill="#052e16" />
            <circle cx="4.8" cy="6.2" r="1.2" fill="#052e16" />
            <circle cx="7" cy="4.8" r="1.2" fill="#052e16" />
            <circle cx="9.4" cy="4.8" r="1.2" fill="#052e16" />
            <circle cx="11.4" cy="6.2" r="1.2" fill="#052e16" />
          </svg>
        </span>
      );
    case 'science':
      return (
        <span
          style={{ width: size, height: size }}
          className="inline-flex shrink-0 items-center justify-center rounded-[3px] border border-zinc-400 bg-zinc-100 shadow-sm"
          title="Science"
        >
          <svg viewBox="0 0 16 16" className="h-3/4 w-3/4">
            <ellipse cx="8" cy="8" rx="5" ry="2" fill="none" stroke="#0f172a" strokeWidth="1.1" transform="rotate(35 8 8)" />
            <ellipse cx="8" cy="8" rx="5" ry="2" fill="none" stroke="#0f172a" strokeWidth="1.1" transform="rotate(-35 8 8)" />
            <circle cx="8" cy="8" r="1.3" fill="#0f172a" />
          </svg>
        </span>
      );
    case 'fighter':
      return (
        <span
          style={{ width: size, height: size }}
          className="inline-flex shrink-0 items-center justify-center rounded-[3px] border border-zinc-400 bg-gradient-to-br from-slate-700 to-slate-950 shadow-sm"
          title="Fighter"
        >
          <svg viewBox="0 0 16 16" className="h-3/4 w-3/4">
            <polygon points="8,2 13,12 8,9.5 3,12" fill="#f8fafc" />
          </svg>
        </span>
      );
    case 'draw':
      return (
        <span
          style={{ width: size, height: size }}
          className="inline-flex shrink-0 items-center justify-center rounded-[3px] border border-sky-200 bg-sky-700 text-[10px] font-bold text-white"
          title="Draw Card"
        >
          🃏
        </span>
      );
    case 'tr':
      return (
        <span
          style={{ width: size, height: size, fontSize: Math.round(size * 0.48) }}
          className="inline-flex shrink-0 items-center justify-center rounded-[3px] border border-orange-300 bg-gradient-to-b from-orange-500 to-red-700 font-display font-black text-white"
          title="Terraform Rating"
        >
          TR
        </span>
      );
  }
};

const TAG_COLORS: Record<Tag, { bg: string; fg: string; glyph: string }> = {
  building: { bg: '#78350f', fg: '#fef3c7', glyph: 'B' },
  space: { bg: '#09090b', fg: '#facc15', glyph: '★' },
  power: { bg: '#7e22ce', fg: '#f3e8ff', glyph: '⚡' },
  science: { bg: '#f8fafc', fg: '#0f172a', glyph: '⚛' },
  jovian: { bg: '#b45309', fg: '#fef3c7', glyph: 'J' },
  earth: { bg: '#1d4ed8', fg: '#dbeafe', glyph: 'E' },
  plant: { bg: '#15803d', fg: '#dcfce7', glyph: 'P' },
  microbe: { bg: '#65a30d', fg: '#1a2e05', glyph: 'M' },
  animal: { bg: '#166534', fg: '#bbf7d0', glyph: 'A' },
  city: { bg: '#64748b', fg: '#f8fafc', glyph: 'C' },
  wild: { bg: '#94a3b8', fg: '#09090b', glyph: '?' },
  event: { bg: '#dc2626', fg: '#fef2f2', glyph: '↓' },
};

export const TagBadge: React.FC<{ tag: Tag; size?: number }> = ({ tag, size = 18 }) => {
  const cfg = TAG_COLORS[tag];
  return (
    <span
      style={{
        width: size,
        height: size,
        backgroundColor: cfg.bg,
        color: cfg.fg,
        fontSize: Math.round(size * 0.56),
      }}
      className="inline-flex shrink-0 items-center justify-center rounded-full border border-zinc-900 font-display font-black shadow-sm ring-1 ring-white/25"
      title={tag}
    >
      {cfg.glyph}
    </span>
  );
};
