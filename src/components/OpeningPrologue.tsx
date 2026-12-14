import React, { useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { DotEmblem } from './DotEmblem';

interface OpeningPrologueProps {
  onComplete: () => void;
  reducedMotion: boolean;
}

export const OpeningPrologue: React.FC<OpeningPrologueProps> = ({
  onComplete,
  reducedMotion,
}) => {
  const [exiting, setExiting] = useState(false);

  const triggerExit = React.useCallback(() => {
    setExiting((already) => {
      if (already) return true;
      window.setTimeout(onComplete, reducedMotion ? 60 : 360);
      return true;
    });
  }, [onComplete, reducedMotion]);

  useEffect(() => {
    const autoTimer = window.setTimeout(() => {
      triggerExit();
    }, reducedMotion ? 850 : 1650);
    return () => window.clearTimeout(autoTimer);
  }, [triggerExit, reducedMotion]);

  return (
    <div
      className={`prologue-screen ${exiting ? 'is-exiting' : ''}`}
      role="dialog"
      aria-label="Welcome to SPACE"
    >
      <div className="prologue-card">
        <p className="prologue-arabic" lang="ar" dir="rtl">
          بسم الله الرحمن الرحيم
        </p>
        <div className="prologue-emblem" aria-hidden="true">
          <span className="prologue-ring" />
          <DotEmblem size={30} className="prologue-grape" />
        </div>
        <h1 className="prologue-title">SPACE</h1>
        <p className="prologue-subtitle">Shared spaces, activities, and conversation.</p>
        <div className="prologue-progress" aria-hidden="true">
          <span className="prologue-progress-bar" />
        </div>
        <button type="button" className="prologue-enter-btn" onClick={triggerExit}>
          <span>Enter</span>
          <ArrowRight size={15} strokeWidth={1.9} />
        </button>
      </div>
    </div>
  );
};
