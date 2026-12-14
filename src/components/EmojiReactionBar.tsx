import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Plus, Smile } from 'lucide-react';

export const EMOJI_CHOICES = ['❤️', '😂', '😮', '😢', '🙏', '🔥', '👍', '🎉'] as const;

interface EmojiReactionBarProps {
  reactions: { emoji: string; userIds: string[] }[] | undefined;
  currentUserId: string;
  onToggle: (emoji: string, alreadyReacted: boolean) => void;
}

export const EmojiReactionBar: React.FC<EmojiReactionBarProps> = ({
  reactions,
  currentUserId,
  onToggle,
}) => {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const pickerRef = useRef<HTMLDivElement>(null);

  const updatePos = () => {
    const el = btnRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const pickerH = 44;
    const gap = 6;
    const spaceAbove = r.top;
    const top =
      spaceAbove >= pickerH + gap
        ? r.top - pickerH - gap
        : r.bottom + gap;
    const left = Math.max(8, Math.min(r.left, window.innerWidth - 190));
    setPos({ top, left });
  };

  useEffect(() => {
    if (!open) return;
    updatePos();
    const close = (e: MouseEvent) => {
      const t = e.target as Node;
      if (ref.current?.contains(t) || pickerRef.current?.contains(t)) return;
      setOpen(false);
    };
    const onScrollOrResize = () => updatePos();
    document.addEventListener('mousedown', close);
    window.addEventListener('scroll', onScrollOrResize, true);
    window.addEventListener('resize', onScrollOrResize);
    return () => {
      document.removeEventListener('mousedown', close);
      window.removeEventListener('scroll', onScrollOrResize, true);
      window.removeEventListener('resize', onScrollOrResize);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const groups = reactions ?? [];
  const reactedEmojis = new Set(
    groups.filter((g) => g.userIds.includes(currentUserId)).map((g) => g.emoji)
  );

  return (
    <div className="emoji-react-bar" ref={ref} onClick={(e) => e.stopPropagation()}>
      {groups.map((g) => {
        const mine = g.userIds.includes(currentUserId);
        return (
          <button
            key={g.emoji}
            type="button"
            className={`emoji-chip ${mine ? 'mine' : ''}`}
            onClick={() => onToggle(g.emoji, mine)}
            title={`${g.userIds.length} reaction${g.userIds.length === 1 ? '' : 's'}`}
          >
            <span>{g.emoji}</span>
            {g.userIds.length > 1 && <span className="emoji-count">{g.userIds.length}</span>}
          </button>
        );
      })}
      <button
        ref={btnRef}
        type="button"
        className="emoji-chip emoji-add"
        onClick={() => {
          if (!open) updatePos();
          setOpen((v) => !v);
        }}
        aria-label="Add reaction"
        title="React"
      >
        {open ? <Smile size={13} strokeWidth={1.8} /> : <Plus size={13} strokeWidth={2} />}
      </button>
      {open &&
        pos &&
        createPortal(
          <div
            ref={pickerRef}
            className="emoji-picker emoji-picker--fixed"
            style={{ top: pos.top, left: pos.left }}
            onClick={(e) => e.stopPropagation()}
          >
            {EMOJI_CHOICES.map((e) => (
              <button
                key={e}
                type="button"
                className={reactedEmojis.has(e) ? 'picked' : ''}
                onClick={() => {
                  onToggle(e, reactedEmojis.has(e));
                  setOpen(false);
                }}
              >
                {e}
              </button>
            ))}
          </div>,
          document.body
        )}
    </div>
  );
};
