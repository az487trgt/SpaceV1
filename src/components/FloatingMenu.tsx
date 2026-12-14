import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MoreHorizontal } from 'lucide-react';

interface FloatingMenuProps {
  open: boolean;
  onToggle: (open: boolean) => void;
  children: React.ReactNode;
  ariaLabel?: string;
}

const EST_W = 170;
const EST_H = 140;
const GAP = 6;
const EDGE = 8;

export const FloatingMenu: React.FC<FloatingMenuProps> = ({
  open,
  onToggle,
  children,
  ariaLabel = 'More options',
}) => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  const updatePos = () => {
    const btn = btnRef.current;
    if (!btn) return;
    const r = btn.getBoundingClientRect();
    const mw = menuRef.current?.offsetWidth || EST_W;
    const mh = menuRef.current?.offsetHeight || EST_H;

    let top = r.bottom + GAP;
    if (top + mh > window.innerHeight - EDGE) top = r.top - mh - GAP;
    if (top < EDGE) top = Math.max(EDGE, window.innerHeight - mh - EDGE);

    let left = r.right - mw;
    if (left < EDGE) left = EDGE;
    if (left + mw > window.innerWidth - EDGE) left = window.innerWidth - mw - EDGE;

    setPos({ top, left });
  };

  useLayoutEffect(() => {
    if (open) updatePos();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (wrapRef.current?.contains(t) || menuRef.current?.contains(t)) return;
      onToggle(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onToggle(false);
    };
    const onReposition = () => updatePos();
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onReposition);
    window.addEventListener('scroll', onReposition, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onReposition);
      window.removeEventListener('scroll', onReposition, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  return (
    <div className="msg-actions" ref={wrapRef} onClick={(e) => e.stopPropagation()}>
      <button
        ref={btnRef}
        type="button"
        className="icon-btn small-icon msg-action-btn"
        onClick={() => onToggle(!open)}
        aria-label={ariaLabel}
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <MoreHorizontal size={14} strokeWidth={1.8} />
      </button>
      {open &&
        pos &&
        createPortal(
          <div
            ref={menuRef}
            className="msg-action-menu msg-action-menu--fixed"
            style={{ top: pos.top, left: pos.left }}
            role="menu"
            onClick={(e) => e.stopPropagation()}
          >
            {children}
          </div>,
          document.body
        )}
    </div>
  );
};
