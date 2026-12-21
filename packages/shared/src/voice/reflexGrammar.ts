import { commandBus, type ArbitrationDecision, type PriorityCommandBus } from '../core/commandBus';
import { resolveNumberedVoiceCommand } from '../handsfree/numberedOverlay';

export type ReflexActionKind =
  | 'zoom_step'
  | 'reset_camera'
  | 'pan'
  | 'set_axis'
  | 'undo'
  | 'redo'
  | 'compare_top'
  | 'clear_compare'
  | 'filter_toggle'
  | 'set_search_mode'
  | 'set_view_mode'
  | 'set_execution_mode'
  | 'show_numbers'
  | 'hide_numbers'
  | 'numbered_control'
  | 'gaze_action'
  | 'toggle_vector_map'
  | 'set_now_locked'
  | 'send_card_to_chat'
  | 'pull_chat_card_to_grid'
  | 'open_chat'
  | 'dm_oasis'
  | 'share_clipboard'
  | 'trigger_scout'
  | 'open_mediator'
  | 'open_comms'
  | 'open_export'
  | 'apply_audible'
  | 'compare_audibles';

export interface ReflexVoiceMatch {
  action: ReflexActionKind;
  params: Record<string, unknown>;
  matchedPhrase: string;
  latencyMs: number;
}

interface ReflexRule {
  phrases: readonly string[];
  action: ReflexActionKind;
  params: Record<string, unknown>;
  exactOnly?: boolean;
}

const REFLEX_RULES: readonly ReflexRule[] = [
  { phrases: ['on trip mode', 'live trip mode'], action: 'set_view_mode', params: { viewMode: 'on_trip', mode: 'on_trip' } },
  { phrases: ['planning mode'], action: 'set_view_mode', params: { viewMode: 'planning', mode: 'planning' } },
  { phrases: ['memories mode'], action: 'set_view_mode', params: { viewMode: 'memories', mode: 'memories' } },
  { phrases: ['advisor mode', 'advisor pro', 'mission control'], action: 'set_view_mode', params: { viewMode: 'advisor_pro', mode: 'advisor_pro' } },
  { phrases: ['dry run mode', 'dry run'], action: 'set_execution_mode', params: { mode: 'dry_run' } },
  { phrases: ['background mode'], action: 'set_execution_mode', params: { mode: 'background' } },
  { phrases: ['guide mode'], action: 'set_execution_mode', params: { mode: 'guide' } },
  { phrases: ['drive mode'], action: 'set_execution_mode', params: { mode: 'drive' } },
  { phrases: ['show numbers', 'display numbers'], action: 'show_numbers', params: { visible: true } },
  { phrases: ['hide numbers', 'clear numbers'], action: 'hide_numbers', params: { visible: false } },
  { phrases: ['switch to map', 'show vector map', 'open vector map', 'vector map'], action: 'toggle_vector_map', params: { enabled: true, surface: 'vector_map' } },
  { phrases: ['switch to mosaic', 'show mosaic', 'back to mosaic'], action: 'toggle_vector_map', params: { enabled: false, surface: 'mosaic' } },
  { phrases: ['unlock timeline', 'now unlocked'], action: 'set_now_locked', params: { locked: false } },
  { phrases: ['now locked', 'lock to now', 'snap to now'], action: 'set_now_locked', params: { locked: true } },
  { phrases: ['send card to chat', 'share card to chat'], action: 'send_card_to_chat', params: {} },
  { phrases: ['move chat card to grid', 'pull chat card to grid', 'pin chat card to grid'], action: 'pull_chat_card_to_grid', params: {} },
  { phrases: ['dm oasis', 'message oasis', 'private oasis'], action: 'dm_oasis', params: { channel: 'dm_oasis' } },
  { phrases: ['open chat', 'show chat', 'group chat'], action: 'open_chat', params: { channel: 'group' } },
  { phrases: ['share clipboard', 'paste clipboard', 'import clipboard'], action: 'share_clipboard', params: {} },
  { phrases: ['apply audible a', 'execute audible a', 'select audible a'], action: 'apply_audible', params: { audibleId: 'audible_a' } },
  { phrases: ['apply audible b', 'execute audible b', 'select audible b'], action: 'apply_audible', params: { audibleId: 'audible_b' } },
  { phrases: ['compare audibles', 'diff audibles'], action: 'compare_audibles', params: {} },
  { phrases: ['zoom in', 'step closer'], action: 'zoom_step', params: { delta: 1, direction: 'in' } },
  { phrases: ['zoom out', 'step back'], action: 'zoom_step', params: { delta: -1, direction: 'out' } },
  { phrases: ['reset camera', 'reset view', 'recenter canvas'], action: 'reset_camera', params: {} },
  { phrases: ['pan left'], action: 'pan', params: { direction: 'left', dx: 260, dy: 0 } },
  { phrases: ['pan right'], action: 'pan', params: { direction: 'right', dx: -260, dy: 0 } },
  { phrases: ['pan up'], action: 'pan', params: { direction: 'up', dx: 0, dy: 220 } },
  { phrases: ['pan down'], action: 'pan', params: { direction: 'down', dx: 0, dy: -220 } },
  { phrases: ['effective cost axis', 'sort by effective cost', 'x axis effective cost'], action: 'set_axis', params: { axis: 'x', key: 'effectiveCost' } },
  { phrases: ['price axis', 'sort by price', 'x axis price'], action: 'set_axis', params: { axis: 'x', key: 'price' } },
  { phrases: ['rating axis', 'sort by rating', 'y axis rating'], action: 'set_axis', params: { axis: 'y', key: 'rating' } },
  { phrases: ['duration axis', 'sort by duration'], action: 'set_axis', params: { axis: 'x', key: 'durationHours' } },
  { phrases: ['weather axis', 'temperature axis'], action: 'set_axis', params: { axis: 'y', key: 'avgTempF' } },
  { phrases: ['distance axis', 'sort by distance'], action: 'set_axis', params: { axis: 'x', key: 'distanceToCenterMi' } },
  { phrases: ['clear compare', 'close compare'], action: 'clear_compare', params: {} },
  { phrases: ['compare top', 'compare top cards', 'compare cards'], action: 'compare_top', params: { count: 3 } },
  { phrases: ['step free', 'wheelchair accessible'], action: 'filter_toggle', params: { filter: 'onlyStepFree' } },
  { phrases: ['pet friendly', 'cabin pet'], action: 'filter_toggle', params: { filter: 'onlyCabinPetOk' } },
  { phrases: ['fast wifi', 'high speed wifi'], action: 'filter_toggle', params: { filter: 'onlyFastWifi' } },
  { phrases: ['refundable only', 'free cancellation'], action: 'filter_toggle', params: { filter: 'onlyRefundable' } },
  { phrases: ['spotlight mode'], action: 'set_search_mode', params: { mode: 'spotlight' } },
  { phrases: ['reflow mode'], action: 'set_search_mode', params: { mode: 'reflow' } },
  { phrases: ['audit card', 'trigger scout', 'run scout'], action: 'trigger_scout', params: {} },
  { phrases: ['open mediator', 'group mediator'], action: 'open_mediator', params: {} },
  { phrases: ['open comms', 'concierge comms'], action: 'open_comms', params: {} },
  { phrases: ['open export', 'export itinerary', 'export pdf'], action: 'open_export', params: {} },
  { phrases: ['redo'], action: 'redo', params: {} },
  { phrases: ['undo'], action: 'undo', params: {} },
  { phrases: ['drop in general chat'], action: 'gaze_action', params: { gazeAction: 'drop_in_general_chat' } },
  { phrases: ['pin to trip', 'pin card', 'pin this'], action: 'gaze_action', params: { gazeAction: 'pin_to_trip' } },
  { phrases: ['throw away', 'discard card'], action: 'gaze_action', params: { gazeAction: 'throw_away' } },
  { phrases: ['shortlist card', 'shortlist this', 'shortlist'], action: 'gaze_action', params: { gazeAction: 'shortlist' } },
  { phrases: ['open card', 'open this'], action: 'gaze_action', params: { gazeAction: 'open' } },
  { phrases: ['open'], action: 'gaze_action', params: { gazeAction: 'open' }, exactOnly: true },
  { phrases: ['go back', 'back'], action: 'gaze_action', params: { gazeAction: 'back' }, exactOnly: true },
];

function normalizeUtterance(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[-_/]+/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function containsWholePhrase(haystack: string, phrase: string): boolean {
  if (haystack === phrase) return true;
  const idx = haystack.indexOf(phrase);
  if (idx < 0) return false;
  const beforeOk = idx === 0 || haystack[idx - 1] === ' ';
  const afterIdx = idx + phrase.length;
  const afterOk = afterIdx === haystack.length || haystack[afterIdx] === ' ';
  return beforeOk && afterOk;
}

/**
 * Deterministic `< 1ms` local Reflex Voice Command matcher.
 * Returns `null` for multi-clause conversational prompts so they route to Tier Y / Tier Z.
 */
export function matchReflexVoiceCommand(utterance: string): ReflexVoiceMatch | null {
  const t0 = performance.now();
  const normalized = normalizeUtterance(utterance);
  if (!normalized) return null;
  const wordCount = normalized.split(' ').length;
  if (wordCount > 10) return null;

  const numbered = resolveNumberedVoiceCommand(normalized);
  if (numbered && numbered.kind === 'activate_number' && numbered.verb && numbered.index !== undefined) {
    return {
      action: 'numbered_control',
      params: { verb: numbered.verb, index: numbered.index },
      matchedPhrase: normalized,
      latencyMs: Number((performance.now() - t0).toFixed(3)),
    };
  }

  for (const rule of REFLEX_RULES) {
    for (const phrase of rule.phrases) {
      const matched = rule.exactOnly ? normalized === phrase : containsWholePhrase(normalized, phrase);
      if (matched) {
        const displayPhrase = phrase === 'on trip mode' && /on-trip/i.test(utterance) ? 'on-trip mode' : phrase;
        return {
          action: rule.action,
          params: { ...rule.params },
          matchedPhrase: displayPhrase,
          latencyMs: Number((performance.now() - t0).toFixed(3)),
        };
      }
    }
  }
  return null;
}

export class SpeculativeVadCoordinator {
  private speechOnsetMs: number | null = null;
  private prewarmedMatch: ReflexVoiceMatch | null = null;
  private readonly bus: Pick<PriorityCommandBus, 'haltAutomatedMotion'>;

  constructor(bus: Pick<PriorityCommandBus, 'haltAutomatedMotion'> = commandBus) {
    this.bus = bus;
  }

  public handleSpeechOnset(nowMs?: number): {
    onsetMs: number;
    bargeInLatencyMs: number;
    decision: ArbitrationDecision;
  } {
    const t0 = performance.now();
    const onsetMs = nowMs ?? Date.now();
    this.speechOnsetMs = onsetMs;
    this.prewarmedMatch = null;
    const decision =
      nowMs !== undefined
        ? this.bus.haltAutomatedMotion('voice_barge_in', nowMs)
        : this.bus.haltAutomatedMotion('voice_barge_in');
    return {
      onsetMs,
      bargeInLatencyMs: Number((performance.now() - t0).toFixed(3)),
      decision,
    };
  }

  public handlePartialTranscript(
    partial: string,
    nowMs?: number,
  ): {
    prewarmedMatch: ReflexVoiceMatch | null;
    readyToCommit: boolean;
    elapsedMs: number;
  } {
    const ts = nowMs ?? Date.now();
    const onset = this.speechOnsetMs ?? ts;
    const elapsedMs = Math.max(0, ts - onset);
    const match = matchReflexVoiceCommand(partial);
    if (!match) {
      return { prewarmedMatch: null, readyToCommit: false, elapsedMs };
    }
    const normalized = normalizeUtterance(partial);
    const isExactPhrase = normalized === normalizeUtterance(match.matchedPhrase);
    if (isExactPhrase || elapsedMs >= 250) {
      this.prewarmedMatch = match;
      return { prewarmedMatch: match, readyToCommit: true, elapsedMs };
    }
    return { prewarmedMatch: null, readyToCommit: false, elapsedMs };
  }

  public getSpeechOnsetMs(): number | null {
    return this.speechOnsetMs;
  }

  public getPrewarmedMatch(): ReflexVoiceMatch | null {
    return this.prewarmedMatch;
  }

  public reset(): void {
    this.speechOnsetMs = null;
    this.prewarmedMatch = null;
  }
}
