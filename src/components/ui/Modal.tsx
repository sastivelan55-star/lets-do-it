import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useEscapeKey } from '../../hooks/useEscapeKey';

interface ModalProps {
  isOpen?: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  maxWidth?: string;
  backdropClassName?: string;
  boxClassName?: string;
}

export default function Modal({
  isOpen = true,
  onClose,
  title,
  children,
  maxWidth = '560px',
  backdropClassName = '',
  boxClassName = '',
}: ModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const titleId = useId();

  useEffect(() => {
    if (!isOpen) return;

    previousFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const prevCount = Number(document.body.dataset.modalLockCount || '0');
    document.body.dataset.modalLockCount = String(prevCount + 1);
    document.body.style.overflow = 'hidden';

    const rafId = requestAnimationFrame(() => {
      const box = dialogRef.current;
      if (!box) return;
      const autoFocusTarget = box.querySelector<HTMLElement>('[autofocus], [data-autofocus]');
      if (autoFocusTarget) {
        autoFocusTarget.focus();
      } else if (!box.contains(document.activeElement)) {
        const firstTextField = box.querySelector<HTMLElement>('input:not([type="hidden"]), textarea');
        if (firstTextField) {
          firstTextField.focus();
        } else {
          box.focus();
        }
      }
    });

    return () => {
      cancelAnimationFrame(rafId);
      const remaining = Math.max(0, Number(document.body.dataset.modalLockCount || '1') - 1);
      if (remaining === 0) {
        delete document.body.dataset.modalLockCount;
        document.body.style.overflow = '';
      } else {
        document.body.dataset.modalLockCount = String(remaining);
      }
      const prevEl = previousFocusRef.current;
      if (prevEl && typeof prevEl.focus === 'function' && document.body.contains(prevEl)) {
        prevEl.focus();
      }
    };
  }, [isOpen]);

  // Close on Escape (LIFO stack so child modals/popovers close first)
  useEscapeKey(isOpen, onClose);

  if (!isOpen) return null;

  const modalNode = (
    <div
      className={`modal-backdrop ${backdropClassName}`.trim()}
      role="presentation"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        ref={dialogRef}
        className={`modal-box ${boxClassName}`.trim()}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        style={{ width: '100%', minWidth: 0, maxWidth: `min(${maxWidth}, calc(100vw - 1.5rem))` }}
        tabIndex={-1}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingBottom: 'var(--space-3)',
            marginBottom: 'var(--space-4)',
            borderBottom: '1px solid var(--border-subtle)',
          }}
        >
          <h2
            id={titleId}
            style={{
              fontSize: 'var(--text-lg)',
              fontWeight: 700,
              letterSpacing: 'var(--tracking-tight)',
              color: 'var(--text-primary)',
            }}
          >
            {title}
          </h2>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={onClose}
            aria-label="Close dialog"
          >
            <X size={16} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode;
}
