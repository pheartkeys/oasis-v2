import { useEffect, useRef, useState } from 'react';

/** The part of the browser's speech recognition we use; TypeScript doesn't ship types for it. */
interface Recognizer {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  abort: () => void;
}

/** `window.oasisDesktop.speech` in the Mac app, where the browser's recognition doesn't work. */
interface MacSpeech {
  available: () => Promise<boolean>;
  start: (locale: string) => Promise<{ ok: boolean; code?: string }>;
  stop: () => Promise<void>;
  /** True starts on a new phrase, false ignores the room. The microphone stays open, so no words are lost. */
  hear: (on: boolean) => Promise<void>;
  onEvent: (handler: (event: { type: string; text?: string; code?: string; onDevice?: boolean }) => void) => () => void;
}

/** What is listening right now: the Mac or the browser. */
interface Ears {
  /** Drops the phrase being heard and listens for a new one. */
  next: () => void;
  /** Hears nothing until `next`. */
  pause: () => void;
  end: () => void;
}

const UNAVAILABLE = "Voice isn't available right now. You can type instead.";
const MAC_BLOCKED =
  "Oasis isn't allowed to hear you. In System Settings, under Privacy & Security, turn on Microphone and Speech Recognition for Oasis. You can type instead.";

const PROBLEMS: Record<string, string> = {
  'not-allowed': 'The microphone is blocked for this site. You can type instead.',
  'audio-capture': 'No microphone found. You can type instead.',
};

/** A browser ends its recognition after a silence. This short wait keeps one that ends at once from spinning. */
const RESTART_MS = 250;

/**
 * Listens for phrase after phrase until `stop`: on the Mac when in the Mac app, else with the browser's recognition.
 * `onPartial` sees the words so far. While `hold` is true it stays live but hears nothing.
 */
export function useListening(
  onPhrase: (phrase: string) => void,
  { onPartial, hold = false }: { onPartial?: (text: string) => void; hold?: boolean } = {},
) {
  const [listening, setListening] = useState(false);
  const [heard, setHeard] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [onDevice, setOnDevice] = useState(false);
  const ears = useRef<Ears | null>(null);
  const handlers = useRef({ onPhrase, onPartial });
  handlers.current = { onPhrase, onPartial };

  const stop = () => {
    ears.current?.end();
    ears.current = null;
    setListening(false);
  };
  const fail = (words: string) => {
    stop();
    setProblem(words);
  };
  const hear = (text: string, isFinal: boolean) => {
    if (!text) return;
    setHeard(text);
    if (isFinal) handlers.current.onPhrase(text);
    else handlers.current.onPartial?.(text);
  };

  const startBrowser = () => {
    const w = window as unknown as Record<string, (new () => Recognizer) | undefined>;
    const Recognition = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    setOnDevice(false);
    if (!Recognition) return fail("This browser can't listen. You can type instead.");
    let current: Recognizer | null = null;
    const pause = () => {
      const old = current;
      current = null;
      old?.abort();
    };
    const next = () => {
      pause();
      const r = new Recognition();
      current = r;
      r.lang = navigator.language;
      r.continuous = true;
      r.interimResults = true;
      r.onresult = (e) => {
        if (current !== r) return;
        const result = e.results[e.results.length - 1];
        hear(result[0].transcript.trim(), result.isFinal);
      };
      r.onerror = (e) => {
        if (current === r && e.error !== 'aborted' && e.error !== 'no-speech') fail(PROBLEMS[e.error] ?? UNAVAILABLE);
      };
      r.onend = () => window.setTimeout(() => { if (current === r) next(); }, RESTART_MS);
      r.start();
    };
    ears.current = { next, pause, end: pause };
    next();
  };

  const startMac = (mac: MacSpeech) => {
    let live = true;
    // Anything before "ready" was left over from an earlier phrase.
    let ready = false;
    let unsubscribe = () => {};
    const say = (on: boolean) => {
      ready = false;
      void mac.hear(on);
    };
    ears.current = {
      next: () => say(true),
      pause: () => say(false),
      end: () => {
        live = false;
        unsubscribe();
        void mac.stop();
      },
    };
    const failed = (code = 'unavailable') => {
      if (live) fail(code === 'not-allowed' ? MAC_BLOCKED : (PROBLEMS[code] ?? UNAVAILABLE));
    };
    void (async () => {
      const available = await mac.available();
      if (!live) return;
      if (!available) return startBrowser();
      unsubscribe = mac.onEvent((event) => {
        if (!live) return;
        if (event.type === 'error') failed(event.code);
        else if (event.type === 'ready') {
          ready = true;
          setOnDevice(event.onDevice === true);
        } else if (ready) hear(event.text?.trim() ?? '', event.type === 'final');
      });
      const result = await mac.start(navigator.language);
      if (!result.ok) failed(result.code);
    })().catch(() => failed());
  };

  const start = () => {
    const mac = (window as unknown as { oasisDesktop?: { speech?: MacSpeech } }).oasisDesktop?.speech;
    stop();
    setHeard('');
    setProblem(null);
    setListening(true);
    if (mac) startMac(mac);
    else startBrowser();
  };

  useEffect(() => {
    if (hold) return ears.current?.pause();
    setHeard('');
    ears.current?.next();
  }, [hold]);

  useEffect(() => () => ears.current?.end(), []);

  return { listening, heard, problem, onDevice, start, stop, next: () => ears.current?.next() };
}
