import React from 'react';

interface DotEmblemProps {
  size?: number;
  className?: string;
}

/**
 * SPACE dot mark — a minimal geometric dot in the black / steel /
 * silver / off-white palette.  Transparent glyph; sits inside the
 * .brand-emblem tile and scales cleanly to favicon size.
 */
export const DotEmblem: React.FC<DotEmblemProps> = ({ size = 18, className = '' }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 32 32"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
    focusable="false"
  >
    <defs>
      <radialGradient id="dotMetal" cx="0.38" cy="0.32" r="0.9">
        <stop offset="0" stopColor="#f4f4f1" />
        <stop offset="0.45" stopColor="#c6c8c7" />
        <stop offset="0.8" stopColor="#838583" />
        <stop offset="1" stopColor="#5c5e5d" />
      </radialGradient>
    </defs>
    <circle cx="16" cy="16" r="10.5" fill="url(#dotMetal)" />
    <circle
      cx="16"
      cy="16"
      r="10.5"
      fill="none"
      stroke="#2a2b2a"
      strokeWidth="0.7"
    />
    <ellipse
      cx="12.4"
      cy="11.6"
      rx="3.1"
      ry="1.9"
      fill="#ffffff"
      opacity="0.35"
      transform="rotate(-24 12.4 11.6)"
    />
  </svg>
);

export default DotEmblem;
