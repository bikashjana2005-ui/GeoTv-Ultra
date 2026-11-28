import { useCallback, useEffect, useRef, useState } from 'react';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResultLike {
  readonly isFinal: boolean;
  readonly length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionResultListLike {
  readonly length: number;
  [index: number]: SpeechRecognitionResultLike;
}

interface SpeechRecognitionEventLike extends Event {
  readonly resultIndex: number;
  readonly results: SpeechRecognitionResultListLike;
}

interface SpeechRecognitionErrorEventLike extends Event {
  readonly error: string;
  readonly message?: string;
}

interface SpeechRecognitionInstanceLike extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onstart: ((this: SpeechRecognitionInstanceLike, ev: Event) => void) | null;
  onend: ((this: SpeechRecognitionInstanceLike, ev: Event) => void) | null;
  onresult:
    | ((
        this: SpeechRecognitionInstanceLike,
        ev: SpeechRecognitionEventLike
      ) => void)
    | null;
  onerror:
    | ((
        this: SpeechRecognitionInstanceLike,
        ev: SpeechRecognitionErrorEventLike
      ) => void)
    | null;
}

type SpeechRecognitionConstructorLike = new () => SpeechRecognitionInstanceLike;

interface WindowWithSpeechRecognition extends Window {
  SpeechRecognition?: SpeechRecognitionConstructorLike;
  webkitSpeechRecognition?: SpeechRecognitionConstructorLike;
}

export type VoiceSearchLang = 'en-IN' | 'hi-IN' | 'bn-IN' | 'ta-IN' | 'te-IN';

export const VOICE_LANG_OPTIONS: Array<{
  code: VoiceSearchLang;
  shortLabel: string;
  label: string;
}> = [
  { code: 'en-IN', shortLabel: 'EN', label: 'English (India)' },
  { code: 'hi-IN', shortLabel: 'HI', label: 'Hindi' },
  { code: 'bn-IN', shortLabel: 'BN', label: 'Bengali' },
  { code: 'ta-IN', shortLabel: 'TA', label: 'Tamil' },
  { code: 'te-IN', shortLabel: 'TE', label: 'Telugu' },
];

function getSpeechRecognitionCtor(): SpeechRecognitionConstructorLike | null {
  if (typeof window === 'undefined') return null;
  const win = window as WindowWithSpeechRecognition;
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

function cleanSpokenQuery(raw: string): string {
  return raw
    .trim()
    .replace(/[।.?!,;]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

interface UseVoiceSearchOptions {
  lang?: VoiceSearchLang;
  onInterimResult?: (transcript: string) => void;
  onFinalResult: (transcript: string) => void;
}

export function useVoiceSearch({
  lang = 'en-IN',
  onInterimResult,
  onFinalResult,
}: UseVoiceSearchOptions) {
  const [isSupported] = useState<boolean>(() =>
    Boolean(getSpeechRecognitionCtor())
  );
  const [isListening, setIsListening] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [error, setError] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionInstanceLike | null>(null);
  const onInterimRef = useRef(onInterimResult);
  const onFinalRef = useRef(onFinalResult);

  useEffect(() => {
    onInterimRef.current = onInterimResult;
    onFinalRef.current = onFinalResult;
  }, [onInterimResult, onFinalResult]);

  const stopListening = useCallback(() => {
    const rec = recognitionRef.current;
    if (rec) {
      try {
        rec.stop();
      } catch {
        // Ignore already-stopped recognition
      }
    }
    setIsListening(false);
  }, []);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  const startListening = useCallback(
    (overrideLang?: VoiceSearchLang) => {
      const Ctor = getSpeechRecognitionCtor();
      if (!Ctor) {
        setError(
          'Voice search is not supported in this browser. Try Chrome, Edge, or Safari.'
        );
        return;
      }

      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // Ignore cleanup errors
        }
        recognitionRef.current = null;
      }

      setError(null);
      setInterimTranscript('');

      try {
        const rec = new Ctor();
        rec.lang = overrideLang || lang;
      rec.continuous = false;
      rec.interimResults = true;
      rec.maxAlternatives = 1;

      let receivedFinal = false;
      let latestTranscript = '';

      rec.onstart = () => {
        setIsListening(true);
      };

      rec.onresult = (event: SpeechRecognitionEventLike) => {
        let finalText = '';
        let interimText = '';

        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i];
          const text = result[0]?.transcript || '';
          if (result.isFinal) {
            finalText += text;
          } else {
            interimText += text;
          }
        }

        const combined = cleanSpokenQuery(finalText || interimText);
        if (combined) {
          latestTranscript = combined;
          setInterimTranscript(combined);
          onInterimRef.current?.(combined);
        }

        if (finalText) {
          const cleaned = cleanSpokenQuery(finalText);
          if (cleaned) {
            receivedFinal = true;
            onFinalRef.current(cleaned);
          }
        }
      };

      rec.onerror = (event: SpeechRecognitionErrorEventLike) => {
        const code = event.error;
        if (code === 'aborted') {
          setIsListening(false);
          return;
        }
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          setError(
            'Microphone access was blocked. Allow microphone permission to search by voice.'
          );
        } else if (code === 'no-speech') {
          setError('No speech detected. Tap the microphone and speak a channel or show.');
        } else if (code === 'audio-capture') {
          setError('No microphone detected on this device.');
        } else if (code === 'network') {
          setError('Voice search requires an active internet connection.');
        } else {
          setError('Voice recognition could not complete. Please try again.');
        }
        setIsListening(false);
      };

      rec.onend = () => {
        if (!receivedFinal && latestTranscript) {
          onFinalRef.current(latestTranscript);
        }
        if (recognitionRef.current === rec) {
          recognitionRef.current = null;
        }
        setIsListening(false);
        setInterimTranscript('');
      };

      recognitionRef.current = rec;
      rec.start();
    } catch {
      setIsListening(false);
      setError('Unable to start microphone. Please check browser permissions.');
    }
  }, [lang]);

  const toggleListening = useCallback(() => {
    if (isListening) {
      stopListening();
    } else {
      startListening();
    }
  }, [isListening, startListening, stopListening]);

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // Ignore unmount abort errors
        }
        recognitionRef.current = null;
      }
    };
  }, []);

  return {
    isSupported,
    isListening,
    interimTranscript,
    error,
    startListening,
    stopListening,
    toggleListening,
    clearError,
  };
}
