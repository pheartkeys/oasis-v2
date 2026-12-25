import { FLIGHT_VERBS, splitAtJson } from '@oasis/shared';

const VERBS: ReadonlySet<string> = new Set(FLIGHT_VERBS);
/** The reply's own words inside JSON that is still arriving, or was cut off. Stops before a cut-off escape. */
const JSON_WORDS = /"(?:shortReply|summary)"\s*:\s*"((?:[^"\\]|\\["\\/bfnrt]|\\u[0-9a-fA-F]{4})*)/;
const SPOKEN = /^(?:say|done)\s+"((?:[^"\\]|\\.)*)/;

/**
 * A whole line shaped like a command, whether or not Oasis would run it: aimed at a card, quoted, or with the
 * settings a command takes. "Next to the beach" and "open to all guests" are sentences.
 */
const COMMAND = new RegExp(
  `^(?:[a-z_]+\\s+#.*|(?:say|done|search)\\s+".*|[a-z]+_[a-z_]+(?:\\s.*)?|(?:${FLIGHT_VERBS.join('|')})(?:\\s+\\d+)?` +
    '|axis\\s+[xy]\\b.*|filter\\s+\\S+\\s+(?:on|off|\\d+)|(?:mode|zoom|pan)\\s+\\S+)\\.?$',
);

/** The line still being written: up to three words after a command's name could yet become that command. */
const couldBeCommand = (line: string) => {
  const words = line.split(/\s+/);
  return /^(?:[a-z_]*|[`~]{1,2})$/.test(line) || (VERBS.has(words[0]) && words.length <= 3);
};

/**
 * The closing JSON's own words, the line after it, and whether it is whole. While it is still arriving, all the rest
 * is JSON.
 */
function readJson(lines: readonly string[], start: number): { words: string; next: number; whole: boolean } {
  for (let end = start + 1; end <= lines.length; end += 1) {
    if (!lines[end - 1].trimEnd().endsWith('}')) continue;
    try {
      const { shortReply, summary } = JSON.parse(lines.slice(start, end).join('\n')) as Record<string, unknown>;
      return { words: [shortReply, summary].find((w) => typeof w === 'string' && w.trim()) as string ?? '', next: end, whole: true };
    } catch {
      /* not the end of it yet */
    }
  }
  const words = JSON_WORDS.exec(lines.slice(start).join(' '))?.[1];
  return { words: words ? (JSON.parse(`"${words.replace(/[\u0000-\u001f]/g, ' ')}"`) as string) : '', next: lines.length, whole: false };
}

/**
 * What a person may see of a reply: words only, never commands, half a command or JSON. The answer is what the
 * closing JSON says. Loose words before it can be a model's notes to itself, so they wait until the reply has ended
 * and only count when there is no whole JSON, not even one without an answer in it.
 */
export function visibleReply(text: string, ended = false): string {
  const lines = text.split(/\r\n?|\n/).flatMap((line) => {
    const [words, json] = splitAtJson(line);
    return json && words.trim() ? [words, json] : [line];
  });
  const prose: string[] = [];
  let spoken = '';
  let json = '';
  let sawJson = false;
  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    if (trimmed.startsWith('{')) {
      const { words, next, whole } = readJson(lines, i);
      json = words || json;
      sawJson ||= whole;
      i = next - 1;
      continue;
    }
    if (/^(?:```|~~~)/.test(trimmed)) continue;
    const bare = trimmed.replace(/^[->]\s*/, '');
    const said = SPOKEN.exec(bare)?.[1];
    if (said !== undefined) spoken = said.replace(/\\$/, '').replace(/\\(["\\])/g, '$1');
    else if (bare && (COMMAND.test(bare) || (i === lines.length - 1 && couldBeCommand(bare)))) continue;
    else prose.push(trimmed);
  }
  return (ended ? json || (!sawJson && prose.join('\n').trim()) || spoken : spoken || json).trim();
}
