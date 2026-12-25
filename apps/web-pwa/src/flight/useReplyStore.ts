import { create } from 'zustand';
import type { ComposerTargetId, FlightCommand, NumberedCard } from '@oasis/shared';

/** Something the model wants to do that waits for one tap. */
export interface FlightOffer {
  id: string;
  label: string;
  commands: FlightCommand[];
  cards: readonly NumberedCard[];
  /** Things that touch the trip or message people are never bundled with changes to the view. */
  kind: 'view' | 'person';
}

export interface ReplyState {
  status: 'idle' | 'thinking' | 'answering' | 'done' | 'stopped';
  text: string;
  /** The subscription being waited for, while its program starts. */
  starting: string | null;
  /** The model being asked right now. */
  asking: string | null;
  /** The model that answered. Null for a built-in answer. */
  model: string | null;
  /** What went wrong on the way, in plain words. */
  note: string | null;
  /** Say, once, where to connect a model. */
  hint: boolean;
  offers: FlightOffer[];
  /** What a model changed on its own and one tap undoes. */
  did: string[];
  /** The conversation that has this answer as a message too. */
  posted: ComposerTargetId | null;
  dismiss: () => void;
}

export const BLANK_REPLY = {
  status: 'idle', text: '', starting: null, asking: null, model: null, note: null, hint: false, offers: [], did: [], posted: null,
} satisfies Partial<ReplyState>;

/** The one answer on screen. A new question starts from blank. */
export const useReplyStore = create<ReplyState>((set) => ({
  ...BLANK_REPLY,
  dismiss: () => set(BLANK_REPLY),
}));
