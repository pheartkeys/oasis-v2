import { useState, type ChangeEvent, type KeyboardEvent } from 'react';
import { WEB_ADDRESS } from '@oasis/shared';
import { stopSpeaking } from '../../flight/speech';

interface Message {
  text: string;
  /** Where the pasted part starts and ends. Null while every word is the person's own. */
  paste: readonly [start: number, end: number] | null;
}

const EMPTY: Message = { text: '', paste: null };

/** Several lines, a link or a long piece arriving at once came from somewhere else, and may say things nobody read. */
const fromElsewhere = (added: string) => /[\r\n]/.test(added) || WEB_ADDRESS.test(added) || added.length > 100;

/**
 * The message after one edit. It goes by what arrived, not by how, so pasting, dropping, a keyboard's clipboard
 * button and undo all count. Once pasted it stays pasted, whatever is typed around it, until the box is empty.
 */
function afterEdit(was: Message, text: string, caret: number): Message {
  if (!text.trim()) return { text, paste: null };
  // What follows the caret didn't change, nor did the shared beginning. The edit is what lies between.
  const same = was.text.endsWith(text.slice(caret)) ? text.length - caret : 0;
  const most = Math.min(was.text.length, text.length) - same;
  let from = 0;
  while (from < most && was.text[from] === text[from]) from += 1;
  const to = text.length - same;
  const gone = was.text.length - same;
  let paste = was.paste;
  if (paste) {
    const [start, end] = paste;
    const newStart = start >= gone ? start + to - gone : Math.min(start, from);
    const newEnd = end <= from ? end : end >= gone ? end + to - gone : to;
    paste = [newStart, Math.max(newStart, newEnd)];
  }
  if (fromElsewhere(text.slice(from, to))) paste = paste ? [Math.min(paste[0], from), Math.max(paste[1], to)] : [from, to];
  return { text, paste };
}

/** A message box that keeps the line breaks of pasted text and knows which part was pasted. Enter sends. */
export function useMessageText() {
  const [{ text, paste }, set] = useState(EMPTY);
  return {
    text,
    /** The pasted part, or undefined when there is none. */
    pasted: paste ? text.slice(...paste) : undefined,
    clear: () => set(EMPTY),
    field: {
      value: text,
      // Browsers without `field-sizing` still grow with the lines.
      rows: Math.min(4, text.split('\n').length),
      enterKeyHint: 'send' as const,
      onChange: (e: ChangeEvent<HTMLTextAreaElement>) => {
        stopSpeaking();
        const { value, selectionEnd } = e.target;
        set((was) => afterEdit(was, value, selectionEnd));
      },
      onKeyDown: (e: KeyboardEvent<HTMLTextAreaElement>) => {
        // While an input method is choosing a word, Enter picks it. Safari only says so with 229.
        if (e.key !== 'Enter' || e.nativeEvent.isComposing || e.keyCode === 229) return;
        e.preventDefault();
        e.currentTarget.form?.requestSubmit();
      },
    },
  };
}
