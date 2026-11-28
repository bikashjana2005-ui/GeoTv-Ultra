import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Channel } from '../types/tv';

interface UseAiSearchSuggestionsOptions {
  query: string;
  scope: 'channels' | 'discover' | 'free' | 'music';
  channels: Channel[];
  enabled?: boolean;
  debounceMs?: number;
}

interface AiSearchState {
  suggestions: string[];
  loading: boolean;
  error: string | null;
  triggerNow: (overrideQuery?: string) => void;
  clearSuggestions: () => void;
}

const sessionCache = new Map<string, string[]>();

export function useAiSearchSuggestions({
  query,
  scope,
  channels,
  enabled = true,
  debounceMs = 340,
}: UseAiSearchSuggestionsOptions): AiSearchState {
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const sampleChannels = useMemo(
    () => channels.slice(0, 40).map((c) => c.name),
    [channels]
  );

  const fetchSuggestions = useCallback(
    async (rawInput: string) => {
      const trimmed = rawInput.trim();
      if (!trimmed) {
        abortRef.current?.abort();
        setSuggestions([]);
        setLoading(false);
        setError(null);
        return;
      }

      const cacheKey = `${scope}::${trimmed.toLowerCase()}`;
      const cached = sessionCache.get(cacheKey);
      if (cached) {
        setSuggestions(cached);
        setLoading(false);
        setError(null);
        return;
      }

      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setLoading(true);
      setError(null);

      try {
        const res = await fetch('/api/ai-search-suggest', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            query: trimmed,
            scope,
            sampleChannels,
          }),
          signal: ctrl.signal,
        });

        const data = (await res.json()) as {
          suggestions?: string[];
          error?: string;
        };

        if (ctrl.signal.aborted) return;

        if (!res.ok) {
          setSuggestions([]);
          setError(data.error || 'AI suggestions unavailable right now.');
          setLoading(false);
          return;
        }

        const list = Array.isArray(data.suggestions)
          ? data.suggestions.filter(
              (item): item is string =>
                typeof item === 'string' && item.trim().length > 0
            )
          : [];

        if (list.length > 0) {
          sessionCache.set(cacheKey, list);
        }
        setSuggestions(list);
        setError(null);
        setLoading(false);
      } catch (err) {
        if ((err as DOMException)?.name === 'AbortError' || ctrl.signal.aborted) {
          return;
        }
        setSuggestions([]);
        setError('Could not reach AI search right now.');
        setLoading(false);
      }
    },
    [scope, sampleChannels]
  );

  useEffect(() => {
    const trimmed = query.trim();
    if (!enabled || trimmed.length < 2) {
      abortRef.current?.abort();
      setLoading(false);
      if (!trimmed) {
        setSuggestions([]);
        setError(null);
      }
      return;
    }

    const timer = window.setTimeout(() => {
      void fetchSuggestions(trimmed);
    }, debounceMs);

    return () => {
      window.clearTimeout(timer);
    };
  }, [query, enabled, debounceMs, fetchSuggestions]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const triggerNow = useCallback(
    (overrideQuery?: string) => {
      const target = (overrideQuery ?? query).trim();
      if (!target) {
        void fetchSuggestions('popular Indian live TV channels');
        return;
      }
      void fetchSuggestions(target);
    },
    [query, fetchSuggestions]
  );

  const clearSuggestions = useCallback(() => {
    abortRef.current?.abort();
    setSuggestions([]);
    setLoading(false);
    setError(null);
  }, []);

  return {
    suggestions,
    loading,
    error,
    triggerNow,
    clearSuggestions,
  };
}
