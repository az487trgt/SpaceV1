import React, { useCallback, useEffect } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';

interface ImageLightboxProps {
  images: Array<{ id: string; url: string; name: string }>;
  index: number;
  onClose: () => void;
  onNavigate: (index: number) => void;
}

/** Full-screen image viewer for Activity galleries. */
export const ImageLightbox: React.FC<ImageLightboxProps> = ({
  images,
  index,
  onClose,
  onNavigate,
}) => {
  const current = images[index];

  const go = useCallback(
    (dir: -1 | 1) => {
      onNavigate((index + dir + images.length) % images.length);
    },
    [index, images.length, onNavigate]
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft') go(-1);
      if (e.key === 'ArrowRight') go(1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, go]);

  if (!current) return null;

  return (
    <div
      className="lightbox-backdrop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Viewing ${current.name}`}
    >
      <button
        type="button"
        className="lightbox-close icon-btn"
        onClick={onClose}
        aria-label="Close image viewer"
      >
        <X size={18} strokeWidth={1.8} />
      </button>
      {images.length > 1 && (
        <>
          <button
            type="button"
            className="lightbox-nav lightbox-prev icon-btn"
            onClick={(e) => { e.stopPropagation(); go(-1); }}
            aria-label="Previous image"
          >
            <ChevronLeft size={20} strokeWidth={1.8} />
          </button>
          <button
            type="button"
            className="lightbox-nav lightbox-next icon-btn"
            onClick={(e) => { e.stopPropagation(); go(1); }}
            aria-label="Next image"
          >
            <ChevronRight size={20} strokeWidth={1.8} />
          </button>
        </>
      )}
      <img
        className="lightbox-img"
        src={current.url}
        alt={current.name}
        onClick={(e) => e.stopPropagation()}
      />
      <div className="lightbox-caption">
        {current.name}
        {images.length > 1 && <span>{index + 1} / {images.length}</span>}
      </div>
    </div>
  );
};

export default ImageLightbox;
