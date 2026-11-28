import { Loader2, Sparkles } from 'lucide-react';
import React from 'react';

interface AiSearchSuggestionsProps {
  suggestions: string[];
  loading: boolean;
  error: string | null;
  onPickSuggestion: (word: string) => void;
  compact?: boolean;
}

export const AiSearchSuggestions: React.FC<AiSearchSuggestionsProps> = ({
  suggestions,
  loading,
  error,
  onPickSuggestion,
  compact = false,
}) => {
  if (!loading && !error && suggestions.length === 0) {
    return null;
  }

  return (
    <div
      aria-label="AI search word suggestions"
      className={`flex items-center gap-1.5 overflow-x-auto no-scrollbar ${
        compact ? 'pt-0.5' : 'pt-1'
      }`}
    >
      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[var(--md-primary)] whitespace-nowrap shrink-0 pr-0.5">
        {loading ? (
          <Loader2 className="w-3 h-3 animate-spin" />
        ) : (
          <Sparkles className="w-3 h-3" />
        )}
        <span>AI</span>
      </span>

      {loading && suggestions.length === 0 && (
        <span className="text-[11px] text-[var(--md-on-surface-variant)] whitespace-nowrap">
          Suggesting channels &amp; keywords...
        </span>
      )}

      {!loading && error && (
        <span className="text-[11px] text-[var(--md-on-surface-variant)] truncate">
          {error}
        </span>
      )}

      {suggestions.map((word) => (
        <button
          key={word}
          type="button"
          onClick={() => onPickSuggestion(word)}
          className={`m3-pressable ${
            compact ? 'h-6 px-2.5 text-[11px]' : 'h-7 px-3 text-xs'
          } rounded-full bg-[var(--md-primary-container)]/85 hover:bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)] border border-[var(--md-primary)]/25 font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-1 transition-colors`}
        >
          <span>{word}</span>
        </button>
      ))}
    </div>
  );
};
