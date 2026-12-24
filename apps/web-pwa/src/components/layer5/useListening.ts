import { useEffect, useRef, useState } from 'react';

/** The part of the browser's speech recognition we use; TypeScript doesn't ship types for it. */
interface Recognizer {
  lang: string;
  interimResults: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  abort: () => void;
}

const PROBLEMS: Record<string, string> = {
  'not-allowed': 'The microphone is blocked for this site. You can type instead.',
  'audio-capture': 'No microphone found. You can type instead.',
  'no-speech': "Didn't catch that. Press the microphone to try again.",
};

/** Listens for one phrase at a time, using the browser's own speech recognition. */
export function useListening(onPhrase: (phrase: string) => void) {
  const [listening, setListening] = useState(false);
  const [heard, setHeard] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const recognizer = useRef<Recognizer | null>(null);
  const handler = useRef(onPhrase);
  handler.current = onPhrase;

  const stop = () => {
    recognizer.current?.abort();
    recognizer.current = null;
    setListening(false);
  };

  const start = () => {
    const w = window as unknown as Record<string, (new () => Recognizer) | undefined>;
    const Recognition = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    setHeard('');
    if (!Recognition) {
      setProblem("This browser can't listen. You can type instead.");
      return;
    }
    recognizer.current?.abort();
    const r = new Recognition();
    recognizer.current = r;
    r.lang = navigator.language;
    r.interimResults = true;
    r.onresult = (e) => {
      const result = e.results[e.results.length - 1];
      const phrase = result[0].transcript.trim();
      setHeard(phrase);
      if (result.isFinal && phrase) handler.current(phrase);
    };
    r.onerror = (e) => {
      if (e.error !== 'aborted') setProblem(PROBLEMS[e.error] ?? "Voice isn't available right now. You can type instead.");
    };
    r.onend = () => {
      if (recognizer.current === r) setListening(false);
    };
    setProblem(null);
    setListening(true);
    r.start();
  };

  useEffect(() => () => recognizer.current?.abort(), []);

  return { listening, heard, problem, start, stop };
}
