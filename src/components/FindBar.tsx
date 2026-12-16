import React, { useEffect, useRef } from 'react';
import { ChevronDown, ChevronUp, Search, X } from 'lucide-react';

interface FindBarProps {
  query: string;
  matchCount: number;
  activeIndex: number;
  onChangeQuery: (value: string) => void;
  onPrev: () => void;
  onNext: () => void;
  onClose: () => void;
}

export const FindBar: React.FC<FindBarProps> = ({
  query,
  matchCount,
  activeIndex,
  onChangeQuery,
  onPrev,
  onNext,
  onClose,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  const displayIndex = matchCount === 0 ? 0 : ((activeIndex % matchCount) + matchCount) % matchCount + 1;

  return (
    <div className="bradel-findbar" role="search" aria-label="Find in document">
      <Search size={14} strokeWidth={1.7} className="bradel-findbar-icon" aria-hidden="true" />
      <input
        ref={inputRef}
        type="text"
        value={query}
        onChange={(e) => onChangeQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            onClose();
          } else if (e.key === 'Enter') {
            e.preventDefault();
            if (e.shiftKey) onPrev();
            else onNext();
          }
        }}
        placeholder="Find in document..."
        aria-label="Find text"
        className="bradel-findbar-input"
      />
      <span className="bradel-findbar-count" aria-live="polite">
        {query.trim() ? `${displayIndex} / ${matchCount}` : ''}
      </span>
      <button
        type="button"
        className="bradel-icon-btn"
        onClick={onPrev}
        disabled={matchCount === 0}
        aria-label="Previous match"
        title="Previous match (Shift+Enter)"
      >
        <ChevronUp size={15} strokeWidth={1.7} />
      </button>
      <button
        type="button"
        className="bradel-icon-btn"
        onClick={onNext}
        disabled={matchCount === 0}
        aria-label="Next match"
        title="Next match (Enter)"
      >
        <ChevronDown size={15} strokeWidth={1.7} />
      </button>
      <button
        type="button"
        className="bradel-icon-btn"
        onClick={onClose}
        aria-label="Close find bar"
        title="Close (Esc)"
      >
        <X size={15} strokeWidth={1.7} />
      </button>
    </div>
  );
};
