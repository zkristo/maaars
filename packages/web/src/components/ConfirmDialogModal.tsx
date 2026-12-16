import React, { useEffect } from 'react';

export interface ConfirmDialogModalProps {
  testId?: string;
  title: string;
  message: string;
  cancelLabel?: string;
  confirmLabel?: string;
  confirmTone?: 'amber' | 'danger' | 'sky';
  onCancel: () => void;
  onConfirm: () => void;
}

const CONFIRM_BTN_TONE: Record<'amber' | 'danger' | 'sky', string> = {
  amber: 'bg-amber-500 text-zinc-950 hover:bg-amber-400',
  danger: 'bg-red-500 text-white hover:bg-red-400',
  sky: 'bg-sky-500 text-zinc-950 hover:bg-sky-400',
};

export const ConfirmDialogModal: React.FC<ConfirmDialogModalProps> = ({
  testId = 'confirm-dialog-modal',
  title,
  message,
  cancelLabel = 'Cancel',
  confirmLabel = 'Confirm',
  confirmTone = 'amber',
  onCancel,
  onConfirm,
}) => {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onCancel]);

  return (
    <div
      data-testid={testId}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-xs rounded-xl border border-amber-400/60 bg-zinc-900 p-4 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="font-display text-sm font-black uppercase tracking-wide text-amber-300">
          {title}
        </h3>
        <p className="mt-2 text-xs leading-relaxed text-zinc-200">{message}</p>
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-md border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-bold text-zinc-200 hover:border-zinc-500"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`rounded-md px-3.5 py-1.5 text-xs font-black ${CONFIRM_BTN_TONE[confirmTone]}`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
