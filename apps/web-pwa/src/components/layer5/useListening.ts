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

/** `window.oasisDesktop.speech` in the Mac app, where the browser's recognition doesn't work. */
interface MacSpeech {
  available: () => Promise<boolean>;
  start: (locale: string) => Promise<{ ok: boolean; code?: string }>;
  stop: () => Promise<void>;
  onEvent: (handler: (event: { type: string; text?: string; code?: string; onDevice?: boolean }) => void) => () => void;
}

const UNAVAILABLE = "Voice isn't available right now. You can type instead.";
const MAC_BLOCKED =
  "Oasis isn't allowed to hear you. In System Settings, under Privacy & Security, turn on Microphone and Speech Recognition for Oasis. You can type instead.";

/** The Mac runs one listener at a time, so starting one ends whichever was running. */
let endMacSession: (() => void) | null = null;

const PROBLEMS: Record<string, string> = {
  'not-allowed': 'The microphone is blocked for this site. You can type instead.',
  'audio-capture': 'No microphone found. You can type instead.',
  'no-speech': "Didn't catch that. Press the microphone to try again.",
};

/**
 * Listens for one phrase at a time: on the Mac when in the Mac app, else with the browser's recognition.
 * `onPartial` sees the words so far; returning true means they're dealt with, so listening stops.
 */
export function useListening(onPhrase: (phrase: string) => void, options?: { onPartial?: (text: string) => boolean }) {
  const [listening, setListening] = useState(false);
  const [heard, setHeard] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [onDevice, setOnDevice] = useState(false);
  const recognizer = useRef<Recognizer | null>(null);
  const macSession = useRef<(() => void) | null>(null);
  const handler = useRef(onPhrase);
  handler.current = onPhrase;
  const partialHandler = useRef(options?.onPartial);
  partialHandler.current = options?.onPartial;

  const stop = () => {
    recognizer.current?.abort();
    recognizer.current = null;
    macSession.current?.();
    setListening(false);
  };

  const startBrowser = () => {
    const w = window as unknown as Record<string, (new () => Recognizer) | undefined>;
    const Recognition = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    setOnDevice(false);
    if (!Recognition) {
      setProblem("This browser can't listen. You can type instead.");
      setListening(false);
      return;
    }
    recognizer.current?.abort();
    const r = new Recognition();
    recognizer.current = r;
    r.lang = navigator.language;
    r.interimResults = true;
    r.onresult = (e) => {
      if (recognizer.current !== r) return;
      const result = e.results[e.results.length - 1];
      const phrase = result[0].transcript.trim();
      setHeard(phrase);
      if (!phrase) return;
      if (result.isFinal) handler.current(phrase);
      else if (partialHandler.current?.(phrase)) stop();
    };
    r.onerror = (e) => {
      if (e.error !== 'aborted') setProblem(PROBLEMS[e.error] ?? UNAVAILABLE);
    };
    r.onend = () => {
      if (recognizer.current === r) setListening(false);
    };
    setListening(true);
    r.start();
  };

  const startMac = (mac: MacSpeech) => {
    let live = true;
    // Anything before "ready" was left over from an earlier phrase.
    let ready = false;
    let unsubscribe = () => {};
    const release = () => {
      live = false;
      unsubscribe();
      macSession.current = null;
      if (endMacSession === end) endMacSession = null;
    };
    const end = () => {
      if (!live) return;
      release();
      void mac.stop();
      setListening(false);
    };
    const fail = (code = 'unavailable') => {
      if (!live) return;
      end();
      setProblem(code === 'not-allowed' ? MAC_BLOCKED : (PROBLEMS[code] ?? UNAVAILABLE));
    };
    endMacSession?.();
    endMacSession = macSession.current = end;
    setListening(true);
    void (async () => {
      const available = await mac.available();
      if (!live) return;
      if (!available) {
        release();
        startBrowser();
        return;
      }
      unsubscribe = mac.onEvent((event) => {
        if (!live) return;
        const text = event.text?.trim() ?? '';
        if (event.type === 'error') fail(event.code);
        else if (event.type === 'ready') {
          ready = true;
          setOnDevice(event.onDevice === true);
        } else if (!ready) return;
        else if (event.type === 'partial') {
          setHeard(text);
          if (text && partialHandler.current?.(text)) end();
        } else if (!text) fail('no-speech');
        else {
          end();
          setHeard(text);
          handler.current(text);
        }
      });
      const result = await mac.start(navigator.language);
      if (!result.ok) fail(result.code);
    })().catch(() => fail());
  };

  const start = () => {
    const mac = (window as unknown as { oasisDesktop?: { speech?: MacSpeech } }).oasisDesktop?.speech;
    setHeard('');
    setProblem(null);
    macSession.current?.();
    if (mac) startMac(mac);
    else startBrowser();
  };

  useEffect(
    () => () => {
      recognizer.current?.abort();
      macSession.current?.();
    },
    [],
  );

  return { listening, heard, problem, onDevice, start, stop };
}
