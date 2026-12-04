import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  headerAction?: React.ReactNode;
  description?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  maxWidth?: 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '3xl' | '4xl' | '5xl' | '6xl';
  showCloseButton?: boolean;
  closeOnOutsideClick?: boolean;
  zIndex?: string;
  contentClassName?: string;
  fixedHeight?: boolean;
}

export const Modal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  title,
  headerAction,
  description,
  children,
  footer,
  maxWidth = 'lg',
  showCloseButton = true,
  closeOnOutsideClick = true,
  zIndex = 'z-[100]',
  contentClassName,
  fixedHeight = false,
}) => {
  const maxWidthClasses = {
    sm: 'max-w-sm',
    md: 'max-w-md',
    lg: 'max-w-lg',
    xl: 'max-w-xl',
    '2xl': 'max-w-2xl',
    '3xl': 'max-w-3xl',
    '4xl': 'max-w-4xl',
    '5xl': 'max-w-5xl',
    '6xl': 'max-w-6xl',
  };

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && closeOnOutsideClick) {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, closeOnOutsideClick, onClose]);

  // Lock body scroll while modal is active
  useEffect(() => {
    if (!isOpen) return;
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = originalOverflow;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return createPortal(
    <div className={cn('fixed inset-0 overflow-y-auto flex items-center justify-center p-3 sm:p-5', zIndex)}>
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-[#3A0A0F]/60 backdrop-blur-sm transition-opacity"
        onClick={() => {
          if (closeOnOutsideClick) {
            onClose();
          }
        }}
        aria-hidden="true"
      />

      {/* Modal Dialog Card */}
      <div
        className={cn(
          'relative w-full my-auto max-h-[calc(100vh-2rem)] sm:max-h-[calc(100vh-3rem)] flex flex-col transform rounded-3xl bg-[#FDF6EC] border border-[#EAD8C0] text-left align-middle shadow-2xl transition-all z-10 overflow-hidden',
          fixedHeight && 'h-[min(42rem,calc(100dvh-2rem))]',
          maxWidthClasses[maxWidth]
        )}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        {(title || showCloseButton) && (
          <div className="shrink-0 flex items-start justify-between px-6 py-4 border-b border-[#EAD8C0] bg-[#FAF4F2]/70">
            <div>
              {title && (
                <div className="text-lg font-black text-[#3A0A0F] tracking-tight">
                  {title}
                </div>
              )}
              {description && (
                <p className="text-xs text-[#6B4F48] mt-0.5">
                  {description}
                </p>
              )}
            </div>
            {headerAction && <div className="ml-auto pl-2">{headerAction}</div>}
            {showCloseButton && (
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl p-1.5 text-[#3A0A0F]/60 hover:text-[#3A0A0F] hover:bg-[#EAD8C0]/60 transition-colors cursor-pointer shrink-0 ml-2"
                aria-label="Close modal"
              >
                <X className="w-5 h-5 stroke-[2.2]" />
              </button>
            )}
          </div>
        )}

        <div className={cn('flex-1 overflow-y-auto min-h-0', contentClassName ?? 'p-5 sm:p-6')}>
          {children}
        </div>

        {footer && (
          <div className="shrink-0 px-6 py-3.5 border-t border-[#EAD8C0] bg-[#FAF4F2] flex items-center justify-end gap-3">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
};

export default Modal;
