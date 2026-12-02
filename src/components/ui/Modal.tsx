import React, { useEffect } from 'react';
import { X } from 'lucide-react';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  children: React.ReactNode;
}

const SIZE_CLASSES: Record<NonNullable<ModalProps['size']>, string> = {
  sm: 'max-w-md',
  md: 'max-w-lg',
  lg: 'max-w-2xl',
  xl: 'max-w-4xl',
};

export function Modal({ open, onClose, title, subtitle, size = 'md', children }: ModalProps) {
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#181C1C]/45 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className={`w-full ${SIZE_CLASSES[size]} max-h-[90vh] overflow-y-auto rounded-xl border border-[#BDC9C6] bg-white shadow-xl dark:border-[#3E4947] dark:bg-[#181C1C]`}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#D9E5E2] px-6 py-4 dark:border-[#3E4947]">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#181C1C] dark:text-[#E0E3E1]">{title}</h2>
            {subtitle && (
              <p className="mt-0.5 text-xs text-[#6E7977] dark:text-[#889391]">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${title}`}
            className="rounded-lg p-1.5 text-[#6E7977] transition-colors hover:bg-[#F1F4F3] hover:text-[#181C1C] dark:text-[#BDC9C6] dark:hover:bg-[#262B2A]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="p-6">{children}</div>
      </div>
    </div>
  );
}
