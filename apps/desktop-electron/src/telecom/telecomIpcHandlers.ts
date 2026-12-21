import crypto from 'node:crypto';
import type Electron from 'electron';
import { redactSecretsFromText, type SecretStorageVault } from '../ai/secretStorage';
import type {
  ConnectedDigitalLifeRow, DigitalLifeConnectionKind, DigitalLifeSqliteStore,
  GazeCalibrationRow, TripMemoriesJournalRow,
} from '../digitalLifeStore';

export interface TelecomLiveCredentialsStatus {
  twilio: boolean; livekitSip: boolean; resend: boolean; postmark: boolean;
}

export interface TelecomVoiceDispatchRequest {
  callId?: string; tripId?: string; toPhone: string; fromPhone?: string; script: string;
  consentPreamble?: string; twoPartyConsentConfirmed?: boolean;
  financialCommitmentUsd?: number; tier3ApprovalToken?: string;
  preferredProvider?: 'twilio' | 'livekit_sip';
}

export interface TelecomEmailDispatchRequest {
  messageId?: string; tripId?: string; to: string; from?: string; subject: string; body: string;
  containsRawPii?: boolean; tier3ApprovalToken?: string;
  preferredProvider?: 'resend' | 'postmark';
}

export interface RegisterTelecomAndDigitalLifeParams {
  ipcMain: Pick<Electron.IpcMain, 'handle'>; store: DigitalLifeSqliteStore;
  vault: SecretStorageVault; isSmoke?: boolean; fetchImpl?: typeof fetch;
}

const DEFAULT_CONSENT_PREAMBLE =
  'Hello, this is an automated Oasis AI concierge call on behalf of a traveler. This call may be recorded for booking accuracy; please confirm you consent to proceed.';
const CONSENT_RE = /\b(consent|record(?:ed|ing)?|ai|automated|concierge)\b/i;

const getVaultSecret = (vault: SecretStorageVault, key: string): string | null => {
  const raw = vault.getSecret(key);
  return raw && raw.trim() ? raw.trim() : null;
};

const scrubError = (vault: SecretStorageVault, err: unknown, extras?: readonly (string | null)[]): string => {
  const msg = err instanceof Error ? err.message : String(err);
  const secrets = (extras ?? []).filter((s): s is string => typeof s === 'string' && s.length > 0);
  return vault.redactText(redactSecretsFromText(msg, secrets));
};

const deterministicId = (prefix: string, seed: string): string =>
  `${prefix}_sim_${crypto.createHash('sha256').update(seed).digest('hex').slice(0, 12)}`;

const escapeXml = (v: string): string =>
  v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

const hasValidTier3Token = (token: unknown): boolean => typeof token === 'string' && token.trim().length >= 8;

async function postLive<T>(doFetch: typeof fetch, url: string, headers: Record<string, string>, body: string, label: string): Promise<T> {
  const res = await doFetch(url, { method: 'POST', headers, body });
  if (!res.ok) throw new Error(`${label} HTTP ${res.status}`);
  return (await res.json().catch(() => ({}))) as T;
}

/** Registers Layer 9 Desktop IPC handlers for Gaze, Digital Life, Telecom, and Memories. */
export function registerTelecomAndDigitalLifeIpcHandlers(params: RegisterTelecomAndDigitalLifeParams): void {
  const { ipcMain, store, vault, isSmoke, fetchImpl } = params;
  const doFetch = fetchImpl ?? globalThis.fetch;

  ipcMain.handle('oasis:gaze:saveCalibration', (_ev, req?: Partial<GazeCalibrationRow> & { calibration?: Record<string, unknown> }) => {
    if (!req?.profileId || !req?.displayKey || !req?.modelId) return { ok: false, error: 'profileId, displayKey, and modelId are required' };
    try {
      const record: GazeCalibrationRow = {
        profileId: req.profileId.trim(),
        displayKey: req.displayKey.trim(),
        modelId: req.modelId.trim(),
        calibrationJson: req.calibrationJson?.trim() || JSON.stringify(req.calibration ?? {}),
        meanErrorPx: Number(req.meanErrorPx ?? 0),
        updatedAt: Number.isFinite(req.updatedAt) ? Number(req.updatedAt) : Date.now(),
      };
      store.saveGazeCalibration(record);
      return { ok: true, profileId: record.profileId, profile: record };
    } catch (err) {
      return { ok: false, error: scrubError(vault, err) };
    }
  });

  ipcMain.handle('oasis:gaze:loadCalibration', (_ev, req?: string | { displayKey?: string }) =>
    store.loadGazeCalibration((typeof req === 'string' ? req : req?.displayKey)?.trim() || undefined),
  );

  ipcMain.handle('oasis:digitalLife:listConnections', (_ev, req?: DigitalLifeConnectionKind | { kind?: DigitalLifeConnectionKind }) =>
    store.listConnections((typeof req === 'string' ? req : req?.kind) || undefined),
  );

  ipcMain.handle('oasis:digitalLife:saveConnection', (_ev, req?: Partial<ConnectedDigitalLifeRow> & { config?: Record<string, unknown> }) => {
    if (!req?.connectionId || !req?.kind || !req?.provider || !req?.accountLabel) {
      return { ok: false, error: 'connectionId, kind, provider, and accountLabel are required' };
    }
    try {
      const record: ConnectedDigitalLifeRow = {
        connectionId: req.connectionId.trim(),
        kind: req.kind,
        provider: req.provider.trim(),
        accountLabel: req.accountLabel.trim(),
        status: req.status?.trim() || 'sandbox',
        configJson: req.configJson?.trim() || JSON.stringify(req.config ?? {}),
        updatedAt: Number.isFinite(req.updatedAt) ? Number(req.updatedAt) : Date.now(),
      };
      store.saveConnection(record);
      return { ok: true, connectionId: record.connectionId, connection: record };
    } catch (err) {
      return { ok: false, error: scrubError(vault, err) };
    }
  });

  ipcMain.handle('oasis:digitalLife:deleteConnection', (_ev, req?: string | { connectionId?: string }) => {
    const connectionId = (typeof req === 'string' ? req : req?.connectionId)?.trim() ?? '';
    if (!connectionId) return { ok: false, deleted: false, error: 'connectionId is required' };
    return { ok: true, connectionId, deleted: store.deleteConnection(connectionId) };
  });

  ipcMain.handle('oasis:telecom:hasLiveCredentials', (): TelecomLiveCredentialsStatus => ({
    twilio: Boolean(getVaultSecret(vault, 'TWILIO_ACCOUNT_SID') && getVaultSecret(vault, 'TWILIO_AUTH_TOKEN')),
    livekitSip: Boolean(getVaultSecret(vault, 'LIVEKIT_SIP_TRUNK_ID')),
    resend: Boolean(getVaultSecret(vault, 'RESEND_API_KEY')),
    postmark: Boolean(getVaultSecret(vault, 'POSTMARK_SERVER_TOKEN')),
  }));

  ipcMain.handle('oasis:telecom:dispatchVoice', async (_ev, req?: TelecomVoiceDispatchRequest) => {
    const toPhone = req?.toPhone?.trim() ?? '';
    const script = req?.script?.trim() ?? '';
    if (!toPhone || !script) return { ok: false, error: 'toPhone and script are required' };
    if (req?.twoPartyConsentConfirmed === false) return { ok: false, blocked: true, reason: 'two_party_consent_required', error: 'Two-party consent confirmation is required' };
    if (req?.consentPreamble !== undefined && !req.consentPreamble.trim()) return { ok: false, blocked: true, reason: 'consent_preamble_required', error: 'Two-party consent preamble cannot be empty' };
    const preamble = req?.consentPreamble?.trim() || DEFAULT_CONSENT_PREAMBLE;
    if (!CONSENT_RE.test(preamble)) return { ok: false, blocked: true, reason: 'consent_preamble_invalid', error: 'Consent preamble must disclose automated/concierge or recording consent' };
    const amountUsd = Number(req?.financialCommitmentUsd ?? 0);
    if (!Number.isFinite(amountUsd) || amountUsd < 0) return { ok: false, error: 'financialCommitmentUsd must be a non-negative finite number' };
    if (amountUsd > 0 && !hasValidTier3Token(req?.tier3ApprovalToken)) {
      return { ok: false, blocked: true, reason: 'tier3_approval_required', error: 'Tier 3 approval token is required when financialCommitmentUsd > 0' };
    }

    const fullScript = script.includes(preamble) ? script : `${preamble} ${script}`;
    const inSmoke = Boolean(isSmoke || process.env.OASIS_SMOKE_TEST === '1');
    const twilioSid = getVaultSecret(vault, 'TWILIO_ACCOUNT_SID');
    const twilioToken = getVaultSecret(vault, 'TWILIO_AUTH_TOKEN');
    const twilioFrom = getVaultSecret(vault, 'TWILIO_FROM_NUMBER');
    const lkTrunkId = getVaultSecret(vault, 'LIVEKIT_SIP_TRUNK_ID');
    const lkUrl = getVaultSecret(vault, 'LIVEKIT_URL');
    const lkKey = getVaultSecret(vault, 'LIVEKIT_API_KEY');
    const secrets = [twilioSid, twilioToken, lkTrunkId, lkKey, req?.tier3ApprovalToken ?? null];

    if (!inSmoke && req?.preferredProvider !== 'twilio' && lkTrunkId) {
      try {
        let callId = req?.callId?.trim() || `lk_${crypto.randomUUID().slice(0, 12)}`;
        if (lkUrl && lkKey && typeof doFetch === 'function') {
          const data = await postLive<{ sip_call_id?: string }>(
            doFetch, `${lkUrl.replace(/\/$/, '')}/twirp/livekit.SIP/CreateSIPParticipant`,
            { 'content-type': 'application/json', authorization: `Bearer ${lkKey}` },
            JSON.stringify({
              sip_trunk_id: lkTrunkId, sip_call_to: toPhone,
              room_name: req?.tripId ? `oasis-${req.tripId}` : `oasis-call-${callId}`,
              participant_identity: `concierge-${callId}`,
              participant_metadata: JSON.stringify({ consentPreambleApplied: true, script: fullScript }),
            }), 'LiveKit SIP',
          );
          if (data.sip_call_id) callId = data.sip_call_id;
        }
        return { ok: true, mode: 'live' as const, provider: 'livekit_sip' as const, callId, status: 'dispatched', consentPreambleApplied: true, tier3Verified: amountUsd > 0, financialCommitmentUsd: amountUsd, dispatchedAt: Date.now() };
      } catch (err) {
        return { ok: false, mode: 'live' as const, provider: 'livekit_sip' as const, error: scrubError(vault, err, secrets) };
      }
    }

    if (!inSmoke && twilioSid && twilioToken) {
      try {
        const auth = Buffer.from(`${twilioSid}:${twilioToken}`).toString('base64');
        const body = new URLSearchParams({
          To: toPhone, From: req?.fromPhone?.trim() || twilioFrom || '+15550000000',
          Twiml: `<Response><Say>${escapeXml(fullScript)}</Say></Response>`,
        }).toString();
        const data = await postLive<{ sid?: string; status?: string }>(
          doFetch, `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(twilioSid)}/Calls.json`,
          { authorization: `Basic ${auth}`, 'content-type': 'application/x-www-form-urlencoded' }, body, 'Twilio Voice',
        );
        return { ok: true, mode: 'live' as const, provider: 'twilio' as const, callId: data.sid || req?.callId?.trim() || `tw_${crypto.randomUUID().slice(0, 12)}`, status: data.status || 'queued', consentPreambleApplied: true, tier3Verified: amountUsd > 0, financialCommitmentUsd: amountUsd, dispatchedAt: Date.now() };
      } catch (err) {
        return { ok: false, mode: 'live' as const, provider: 'twilio' as const, error: scrubError(vault, err, secrets) };
      }
    }

    const provider = req?.preferredProvider ?? 'twilio';
    return {
      ok: true, mode: 'sandbox' as const, provider,
      callId: req?.callId?.trim() || deterministicId('call', `${provider}|${toPhone}|${fullScript}|${amountUsd}`),
      status: 'simulated_connected', consentPreambleApplied: true, consentPreamble: preamble,
      tier3Verified: amountUsd > 0, financialCommitmentUsd: amountUsd, dispatchedAt: Date.now(),
    };
  });

  ipcMain.handle('oasis:telecom:dispatchEmail', async (_ev, req?: TelecomEmailDispatchRequest) => {
    const to = req?.to?.trim() ?? '';
    const subject = req?.subject?.trim() ?? '';
    const body = req?.body?.trim() ?? '';
    if (!to || !subject || !body) return { ok: false, error: 'to, subject, and body are required' };
    const containsRawPii = Boolean(req?.containsRawPii);
    if (containsRawPii && !hasValidTier3Token(req?.tier3ApprovalToken)) {
      return { ok: false, blocked: true, reason: 'tier3_approval_required', error: 'Tier 3 approval token is required when containsRawPii is true' };
    }

    const inSmoke = Boolean(isSmoke || process.env.OASIS_SMOKE_TEST === '1');
    const resendKey = getVaultSecret(vault, 'RESEND_API_KEY');
    const postmarkToken = getVaultSecret(vault, 'POSTMARK_SERVER_TOKEN');
    const fromEmail = req?.from?.trim() || getVaultSecret(vault, 'TELECOM_FROM_EMAIL') || 'concierge@oasis.travel';
    const secrets = [resendKey, postmarkToken, req?.tier3ApprovalToken ?? null];

    if (!inSmoke && postmarkToken && (req?.preferredProvider === 'postmark' || !resendKey)) {
      try {
        const data = await postLive<{ MessageID?: string }>(
          doFetch, 'https://api.postmarkapp.com/email',
          { 'content-type': 'application/json', accept: 'application/json', 'x-postmark-server-token': postmarkToken },
          JSON.stringify({ From: fromEmail, To: to, Subject: subject, TextBody: body }), 'Postmark',
        );
        return { ok: true, mode: 'live' as const, provider: 'postmark' as const, messageId: data.MessageID || req?.messageId?.trim() || `pm_${crypto.randomUUID().slice(0, 12)}`, status: 'sent', tier3Verified: containsRawPii, dispatchedAt: Date.now() };
      } catch (err) {
        return { ok: false, mode: 'live' as const, provider: 'postmark' as const, error: scrubError(vault, err, secrets) };
      }
    }

    if (!inSmoke && resendKey) {
      try {
        const data = await postLive<{ id?: string }>(
          doFetch, 'https://api.resend.com/emails',
          { 'content-type': 'application/json', authorization: `Bearer ${resendKey}` },
          JSON.stringify({ from: fromEmail, to: [to], subject, text: body }), 'Resend',
        );
        return { ok: true, mode: 'live' as const, provider: 'resend' as const, messageId: data.id || req?.messageId?.trim() || `rs_${crypto.randomUUID().slice(0, 12)}`, status: 'sent', tier3Verified: containsRawPii, dispatchedAt: Date.now() };
      } catch (err) {
        return { ok: false, mode: 'live' as const, provider: 'resend' as const, error: scrubError(vault, err, secrets) };
      }
    }

    const provider = req?.preferredProvider ?? 'resend';
    return {
      ok: true, mode: 'sandbox' as const, provider,
      messageId: req?.messageId?.trim() || deterministicId('email', `${provider}|${to}|${subject}|${body}`),
      status: 'simulated_sent', tier3Verified: containsRawPii, dispatchedAt: Date.now(),
    };
  });

  ipcMain.handle('oasis:memories:saveJournal', (_ev, req?: Partial<TripMemoriesJournalRow> & { journal?: Record<string, unknown> }) => {
    if (!req?.tripId) return { ok: false, error: 'tripId is required' };
    try {
      const record: TripMemoriesJournalRow = {
        tripId: req.tripId.trim(),
        journalJson: req.journalJson?.trim() || JSON.stringify(req.journal ?? {}),
        profileOptIn: Boolean(req.profileOptIn),
        updatedAt: Number.isFinite(req.updatedAt) ? Number(req.updatedAt) : Date.now(),
      };
      store.saveMemoriesJournal(record);
      return { ok: true, tripId: record.tripId, journal: record };
    } catch (err) {
      return { ok: false, error: scrubError(vault, err) };
    }
  });

  ipcMain.handle('oasis:memories:loadJournal', (_ev, req?: string | { tripId?: string }) => {
    const tripId = (typeof req === 'string' ? req : req?.tripId)?.trim() ?? '';
    return tripId ? store.loadMemoriesJournal(tripId) : null;
  });
}
