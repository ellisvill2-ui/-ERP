import React, { useEffect } from 'react';
import { X } from 'lucide-react';

interface SlideOverDrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  eyebrow?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export const SlideOverDrawer: React.FC<SlideOverDrawerProps> = ({
  open,
  onClose,
  title,
  subtitle,
  eyebrow,
  children,
  footer,
}) => {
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
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className="fixed inset-0 bg-[#141414]/35 transition-opacity"
        onClick={onClose}
      />
      <aside className="relative z-10 w-full max-w-xl bg-white border-l border-[#E8E6E1] h-full flex flex-col animate-slide-in-right">
        <div className="px-6 py-4 border-b border-[#E8E6E1] flex items-start justify-between gap-4 bg-[#FAF9F6]">
          <div className="min-w-0">
            {eyebrow && (
              <div className="text-[11px] font-mono tracking-wider uppercase text-[#8C7355]">
                {eyebrow}
              </div>
            )}
            <h3 className="text-base font-semibold text-[#141414] truncate mt-0.5">
              {title}
            </h3>
            {subtitle && (
              <p className="text-xs text-[#6B6861] mt-0.5 truncate">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            aria-label="상세 패널 닫기"
            onClick={onClose}
            className="p-1.5 rounded border border-[#E8E6E1] bg-white text-[#6B6861] hover:text-[#141414] hover:border-[#141414] transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">{children}</div>

        {footer && (
          <div className="px-6 py-4 border-t border-[#E8E6E1] bg-[#FAF9F6] flex items-center justify-end gap-2">
            {footer}
          </div>
        )}
      </aside>
    </div>
  );
};
