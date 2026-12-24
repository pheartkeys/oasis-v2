import { FLIGHT_VERBS } from '@oasis/shared';

const VERBS: ReadonlySet<string> = new Set(FLIGHT_VERBS);
/** The reply's own words inside the closing JSON, as far as they have arrived. Stops before a cut-off escape. */
const JSON_WORDS = /"(?:shortReply|summary)"\s*:\s*"((?:[^"\\]|\\["\\/bfnrt]|\\u[0-9a-fA-F]{4})*)/;
const SPOKEN = /^(?:say|done)\s+"((?:[^"\\]|\\.)*)/;

/** Anything shaped like a command, whether or not Oasis knows it. A bulleted sentence may start with "open". */
function looksLikeCommand(line: string, bulleted: boolean): boolean {
  const [verb, arg = ''] = line.split(/\s+/, 2);
  if (/^[a-z_]+$/.test(verb) && /^#/.test(arg)) return true;
  return VERBS.has(verb.replace(/\.$/, '')) && (!bulleted || !arg || /^"/.test(arg));
}

/**
 * What a person may see of a reply that is still arriving: words only. Commands, half a command and the JSON
 * at the end are left out, so nothing flickers past that isn't meant for people.
 */
export function visibleReply(text: string): string {
  const lines = text.split(/\r\n?|\n/);
  const prose: string[] = [];
  let spoken = '';
  let json = '';
  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    if (/^(?:\{|```|~~~)/.test(trimmed)) {
      const words = JSON_WORDS.exec(lines.slice(i).join(' '))?.[1];
      json = words ? (JSON.parse(`"${words.replace(/[\u0000-\u001f]/g, ' ')}"`) as string) : '';
      break;
    }
    const bare = trimmed.replace(/^[->]\s*/, '');
    const said = SPOKEN.exec(bare)?.[1];
    if (said !== undefined) spoken = said.replace(/\\$/, '').replace(/\\(["\\])/g, '$1');
    else if (looksLikeCommand(bare, bare !== trimmed)) continue;
    // The last line isn't finished: one lowercase word could still become a command.
    else if (i === lines.length - 1 && /^(?:[a-z_]*\s*|[`~]{1,2})$/.test(bare)) continue;
    else prose.push(trimmed);
  }
  return (prose.join('\n').trim() || spoken || json).trim();
}
