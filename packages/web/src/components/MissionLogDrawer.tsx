import React from 'react';
import { PlayerView } from '@maaars/engine';
import { X } from 'lucide-react';

export const MissionLogDrawer: React.FC<{
  open: boolean;
  log: PlayerView['log'];
  onClose: () => void;
}> = ({ open, log, onClose }) => {
  if (!open) return null;

  return (
    <div className="fixed inset-y-0 right-0 z-50 flex w-80 max-w-full flex-col border-l border-zinc-800 bg-zinc-900/95 shadow-2xl backdrop-blur-md">
      <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
        <span className="font-display text-xs font-bold uppercase tracking-wider text-amber-300">
          Mission Log
        </span>
        <button
          type="button"
          onClick={onClose}
          className="rounded p-1 text-zinc-400 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="thin-scroll flex-1 space-y-1.5 overflow-y-auto overscroll-contain p-3 text-xs">
        {[...log].reverse().map((entry) => (
          <div
            key={entry.id}
            className="rounded border border-zinc-800/80 bg-zinc-950/80 px-2.5 py-1.5 text-zinc-300"
          >
            <span className="mr-1.5 font-mono text-[10px] text-amber-400">
              G{entry.generation}
            </span>
            {entry.message}
          </div>
        ))}
      </div>
    </div>
  );
};
