import { create } from 'zustand';

const STORAGE_KEY = 'oasis-voice-muted';

function readMuted(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

/** Whether Oasis answers spoken questions out loud, remembered on this device, and whether it is speaking now. */
export const useSpeechStore = create<{ muted: boolean; speaking: boolean }>(() => ({ muted: readMuted(), speaking: false }));

const synth = () => (typeof window === 'undefined' ? undefined : window.speechSynthesis);

/** Goes up whenever the person takes over: talks, types, mutes or closes the voice bar. */
let turn = 0;
export const speechTurn = (): number => turn;

/** What is being read aloud. A browser may drop it, and never say it ended, when nothing holds on to it. */
let spoken: SpeechSynthesisUtterance | null = null;
let quietTimer: number | undefined;
/** The last word is still in the air when the browser says it is done. */
const ECHO_MS = 250;

function doneSpeaking(): void {
  window.clearTimeout(quietTimer);
  spoken = null;
  if (useSpeechStore.getState().speaking) useSpeechStore.setState({ speaking: false });
}

export function stopSpeaking(): void {
  turn += 1;
  doneSpeaking();
  synth()?.cancel();
}

/** Turns the voice bar's microphone off. The bar fills this in while it is open. */
let microphoneOff = () => {};
export const onStopListening = (off: () => void): void => { microphoneOff = off; };
export const stopListening = (): void => microphoneOff();

export function setMuted(muted: boolean): void {
  useSpeechStore.setState({ muted });
  if (muted) stopSpeaking();
  try {
    localStorage.setItem(STORAGE_KEY, muted ? '1' : '0');
  } catch {
    /* private mode: it holds until the page closes */
  }
}

/** Reads an answer aloud, unless the person has taken over since they asked. */
export function speak(text: string, askedOn: number): void {
  const voice = synth();
  if (!voice || !text || askedOn !== turn || useSpeechStore.getState().muted) return;
  doneSpeaking();
  voice.cancel();
  const words = new SpeechSynthesisUtterance(text);
  const doneIn = (ms: number) => {
    window.clearTimeout(quietTimer);
    quietTimer = window.setTimeout(doneSpeaking, ms);
  };
  words.lang = navigator.language;
  words.onend = words.onerror = () => { if (spoken === words) doneIn(ECHO_MS); };
  spoken = words;
  useSpeechStore.setState({ speaking: true });
  // The microphone waits for the end, so it can't depend on the browser reporting it. Speech takes about 70 ms a letter.
  doneIn(3000 + text.length * 120);
  voice.speak(words);
}
