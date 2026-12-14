import React from 'react';
import { MemberTone } from '../types/domain';
import { generateSpaceMonogram, getTonePalette } from '../utils/thumbnail';

interface SpaceThumbnailProps {
  name: string;
  imageUrl?: string | null;
  tone?: MemberTone;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  variant?: 'badge' | 'cover';
  className?: string;
}

export const SpaceThumbnail: React.FC<SpaceThumbnailProps> = ({
  name,
  imageUrl,
  tone = 'blue',
  size = 'md',
  variant = 'badge',
  className = '',
}) => {
  const monogram = generateSpaceMonogram(name);
  const palette = getTonePalette(tone);

  if (imageUrl) {
    return (
      <div
        className={`space-thumb space-thumb--${size} space-thumb--${variant} has-image ${className}`}
      >
        <img src={imageUrl} alt={`${name} thumbnail`} loading="lazy" />
      </div>
    );
  }

  return (
    <div
      className={`space-thumb space-thumb--${size} space-thumb--${variant} is-monogram ${className}`}
      style={
        {
          '--thumb-bg': palette.bg,
          '--thumb-border': palette.border,
          '--thumb-text': palette.text,
          '--thumb-glow': palette.glow,
        } as React.CSSProperties
      }
      aria-label={`${name} monogram`}
    >
      <span className="space-thumb-monogram">{monogram}</span>
    </div>
  );
};
