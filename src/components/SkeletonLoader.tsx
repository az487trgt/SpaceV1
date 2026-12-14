import React from 'react';

interface SkeletonLoaderProps {
  variant?: 'spaces' | 'feed';
}

export const SkeletonLoader: React.FC<SkeletonLoaderProps> = ({ variant = 'spaces' }) => {
  if (variant === 'feed') {
    return (
      <div className="skeleton-feed" aria-busy="true" aria-label="Loading conversation">
        <div className="skeleton-row">
          <div className="skeleton-circle" />
          <div className="skeleton-bubble short" />
        </div>
        <div className="skeleton-row mine">
          <div className="skeleton-bubble medium" />
        </div>
        <div className="skeleton-row">
          <div className="skeleton-circle" />
          <div className="skeleton-card-box" />
        </div>
      </div>
    );
  }

  return (
    <div className="page" aria-busy="true" aria-label="Loading Spaces">
      <div className="skeleton-head">
        <div className="skeleton-line title" />
      </div>
      <div className="parent-space-grid">
        {[1, 2].map((key) => (
          <div className="skeleton-space-card" key={key}>
            <div className="skeleton-square" />
            <div className="skeleton-lines">
              <div className="skeleton-line title" />
              <div className="skeleton-line sub" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
