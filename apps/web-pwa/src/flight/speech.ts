import { create } from 'zustand';

const STORAGE_KEY = 'oasis-voice-muted';

function readMuted(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

/** Whether Oasis answers spoken questions out loud. Remembered on this device. */
export const useSpeechStore = create<{ muted: boolean }>(() => ({ muted: readMuted() }));

const synth = () => (typeof window === 'undefined' ? undefined : window.speechSynthesis);

/** Goes up whenever the person takes over: talks, types, mutes or closes the voice bar. */
let turn = 0;
export const speechTurn = (): number => turn;

export function stopSpeaking(): void {
  turn += 1;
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
  voice.cancel();
  const words = new SpeechSynthesisUtterance(text);
  words.lang = navigator.language;
  voice.speak(words);
}
