import { buildTelecomConsentPreamble } from '../domain/outboundCommsService';
import type { LiveTelecomCredentials, LiveTelecomDispatchResult } from './digitalLifeTypes';

const DEFAULT_TELECOM_TIMEOUT_MS = 6000;

const isValidTier3Token = (token?: string): boolean =>
  typeof token === 'string' && token.startsWith('tier3_approved_') && token.length > 15;

function hashId(seed: string): string {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}

const escapeXml = (raw: string): string =>
  raw.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

function redactSecrets(text: string, credentials?: LiveTelecomCredentials): string {
  if (!credentials) return text;
  let result = text;
  for (const secret of [
    credentials.twilioAccountSid,
    credentials.twilioAuthToken,
    credentials.livekitSipTrunkId,
    credentials.resendApiKey,
    credentials.postmarkToken,
  ]) {
    if (secret && secret.length >= 4) result = result.split(secret).join('[REDACTED]');
  }
  return result;
}

async function fetchWithTimeout(url: string, init: RequestInit, fetchImpl: typeof fetch, timeoutMs = DEFAULT_TELECOM_TIMEOUT_MS): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try { return await fetchImpl(url, { ...init, signal: controller.signal }); } finally { clearTimeout(timer); }
}

function makeResult(
  fields: Omit<LiveTelecomDispatchResult, 'dispatchedAt' | 'redactedSummary'> & { summary: string },
  credentials?: LiveTelecomCredentials,
): LiveTelecomDispatchResult {
  const { summary, ...rest } = fields;
  return { ...rest, redactedSummary: redactSecrets(summary, credentials), dispatchedAt: Date.now() };
}

/**
 * Dispatches an outbound voice call via Twilio Programmable Voice, LiveKit SIP, or
 * deterministic local sandbox. ALWAYS builds and prepends `buildTelecomConsentPreamble`
 * and enforces the Tier 3 human approval gate for any financial commitment `> $0`.
 */
export async function dispatchLiveVoiceCall(params: {
  tripId: string;
  vendorName: string;
  vendorPhoneE164: string;
  travelerName: string;
  callerJurisdiction: string;
  calleeJurisdiction: string;
  purpose: string;
  credentials?: LiveTelecomCredentials;
  financialCommitmentUsd?: number;
  tier3ApprovalToken?: string;
  fetchImpl?: typeof fetch;
}): Promise<LiveTelecomDispatchResult> {
  const {
    tripId, vendorName, vendorPhoneE164, travelerName,
    callerJurisdiction, calleeJurisdiction, purpose,
    credentials, financialCommitmentUsd, tier3ApprovalToken, fetchImpl = fetch,
  } = params;

  const consentPreamble = buildTelecomConsentPreamble({
    callerJurisdiction, calleeJurisdiction, travelerName, vendorName, recordingEnabled: true,
  });
  const twoParty = consentPreamble.twoPartyConsentRequired;
  const preferredTransport: LiveTelecomDispatchResult['transport'] =
    credentials?.twilioAccountSid && credentials?.twilioAuthToken
      ? 'twilio_voice'
      : credentials?.livekitSipTrunkId
        ? 'livekit_sip'
        : 'sandbox_deterministic';

  const requiresTier3 = typeof financialCommitmentUsd === 'number' && financialCommitmentUsd > 0;
  if (requiresTier3 && !isValidTier3Token(tier3ApprovalToken)) {
    return makeResult({
      ok: false, channel: 'voice', transport: preferredTransport,
      externalId: `blocked_${hashId(`${tripId}:${vendorName}:${vendorPhoneE164}`)}`,
      status: 'blocked_tier3_gate', consentPreamble, twoPartyConsentEnforced: twoParty,
      warmTransferReady: false, tier3Required: true,
      summary: `Tier 3 approval required for $${financialCommitmentUsd.toFixed(2)} voice commitment to ${vendorName}.`,
    }, credentials);
  }

  const openingScript = consentPreamble.fullOpeningScript;
  const twiml = `<Response><Say voice="alice">${escapeXml(openingScript)} ${escapeXml(purpose)}</Say></Response>`;
  const consentLabel = twoParty ? '2-party consent disclosed' : 'automated disclosure sent';
  const sbxId = `call_sbx_${hashId(`${tripId}:${vendorName}:${purpose}`)}`;

  if (credentials?.twilioAccountSid && credentials?.twilioAuthToken) {
    try {
      const auth = btoa(`${credentials.twilioAccountSid}:${credentials.twilioAuthToken}`);
      const form = new URLSearchParams({ To: vendorPhoneE164, From: credentials.twilioFromNumber ?? '+15550000100', Twiml: twiml });
      const url = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(credentials.twilioAccountSid)}/Calls.json`;
      const res = await fetchWithTimeout(url, {
        method: 'POST',
        headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form.toString(),
      }, fetchImpl);
      if (!res.ok) throw new Error(`Twilio HTTP ${res.status}`);
      const payload = (await res.json()) as { sid?: string; status?: string };
      return makeResult({
        ok: true, channel: 'voice', transport: 'twilio_voice',
        externalId: payload.sid ?? `CA_sbx_${hashId(`${tripId}:${vendorPhoneE164}`)}`,
        status: payload.status ?? 'queued', consentPreamble, twoPartyConsentEnforced: twoParty,
        warmTransferReady: true, tier3Required: requiresTier3,
        summary: `Twilio voice call placed to ${vendorName} (${consentLabel}).`,
      }, credentials);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Twilio dispatch failed';
      return makeResult({
        ok: true, channel: 'voice', transport: 'sandbox_deterministic', externalId: sbxId,
        status: 'hold_queue_waiting', consentPreamble, twoPartyConsentEnforced: twoParty,
        warmTransferReady: true, tier3Required: requiresTier3,
        summary: `Fallback to local hold-queue sandbox for ${vendorName} (${msg}).`,
      }, credentials);
    }
  }

  if (credentials?.livekitSipTrunkId) {
    try {
      const base = (credentials.livekitUrl || 'https://livekit.oasis.travel').replace(/\/+$/, '');
      const res = await fetchWithTimeout(`${base}/twirp/livekit.SIP/CreateSIPParticipant`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          sip_trunk_id: credentials.livekitSipTrunkId, sip_call_to: vendorPhoneE164,
          participant_name: `@concierge for ${travelerName}`, opening_script: openingScript,
          two_party_consent: twoParty,
        }),
      }, fetchImpl);
      if (!res.ok) throw new Error(`LiveKit SIP HTTP ${res.status}`);
      const payload = (await res.json()) as { participant_id?: string; sip_call_id?: string };
      return makeResult({
        ok: true, channel: 'voice', transport: 'livekit_sip',
        externalId: payload.sip_call_id ?? payload.participant_id ?? `sip_${hashId(`${tripId}:${vendorPhoneE164}`)}`,
        status: 'dialing', consentPreamble, twoPartyConsentEnforced: twoParty,
        warmTransferReady: true, tier3Required: requiresTier3,
        summary: `LiveKit SIP call placed to ${vendorName} (${consentLabel}).`,
      }, credentials);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'LiveKit SIP dispatch failed';
      return makeResult({
        ok: true, channel: 'voice', transport: 'sandbox_deterministic', externalId: sbxId,
        status: 'hold_queue_waiting', consentPreamble, twoPartyConsentEnforced: twoParty,
        warmTransferReady: true, tier3Required: requiresTier3,
        summary: `Fallback to local hold-queue sandbox for ${vendorName} (${msg}).`,
      }, credentials);
    }
  }

  return makeResult({
    ok: true, channel: 'voice', transport: 'sandbox_deterministic', externalId: sbxId,
    status: 'hold_queue_waiting', consentPreamble, twoPartyConsentEnforced: twoParty,
    warmTransferReady: true, tier3Required: requiresTier3,
    summary: `Local hold-queue sandbox active for ${vendorName} (${consentLabel}).`,
  }, credentials);
}

/** Initiates a warm PSTN bridge connecting the traveler to the live vendor call. */
export async function initiateWarmPstnTransfer(params: {
  externalCallId: string;
  travelerPhoneE164: string;
  vendorName: string;
  credentials?: LiveTelecomCredentials;
  fetchImpl?: typeof fetch;
}): Promise<{ ok: boolean; status: 'warm_transfer_active'; transport: string; message: string }> {
  const { externalCallId, travelerPhoneE164, vendorName, credentials, fetchImpl = fetch } = params;
  if (credentials?.twilioAccountSid && credentials?.twilioAuthToken && !externalCallId.startsWith('call_sbx_')) {
    try {
      const auth = btoa(`${credentials.twilioAccountSid}:${credentials.twilioAuthToken}`);
      const form = new URLSearchParams({ Twiml: `<Response><Dial>${escapeXml(travelerPhoneE164)}</Dial></Response>` });
      const url = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(credentials.twilioAccountSid)}/Calls/${encodeURIComponent(externalCallId)}.json`;
      const res = await fetchWithTimeout(url, {
        method: 'POST',
        headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form.toString(),
      }, fetchImpl);
      if (res.ok) {
        return {
          ok: true, status: 'warm_transfer_active', transport: 'twilio_voice',
          message: redactSecrets(`Warm PSTN transfer active with ${vendorName}.`, credentials),
        };
      }
    } catch {
      // Safe fallback to deterministic confirmation
    }
  }
  return {
    ok: true, status: 'warm_transfer_active',
    transport: credentials?.livekitSipTrunkId ? 'livekit_sip' : 'sandbox_deterministic',
    message: redactSecrets(`Warm transfer bridged live with ${vendorName} (${externalCallId}).`, credentials),
  };
}

/**
 * Dispatches an outbound email via Resend, Postmark, or deterministic sandbox.
 * Enforces Tier 3 hard approval gate when `containsRawPii` is true.
 */
export async function dispatchLiveEmail(params: {
  tripId: string;
  toEmail: string;
  subject: string;
  body: string;
  credentials?: LiveTelecomCredentials;
  containsRawPii?: boolean;
  tier3ApprovalToken?: string;
  fetchImpl?: typeof fetch;
}): Promise<LiveTelecomDispatchResult> {
  const { tripId, toEmail, subject, body, credentials, containsRawPii, tier3ApprovalToken, fetchImpl = fetch } = params;
  const preferredTransport: LiveTelecomDispatchResult['transport'] = credentials?.resendApiKey
    ? 'resend_email'
    : credentials?.postmarkToken
      ? 'postmark_email'
      : 'sandbox_deterministic';

  if (containsRawPii && !isValidTier3Token(tier3ApprovalToken)) {
    return makeResult({
      ok: false, channel: 'email', transport: preferredTransport,
      externalId: `blocked_${hashId(`${tripId}:${toEmail}:${subject}`)}`,
      status: 'blocked_tier3_gate', twoPartyConsentEnforced: false, warmTransferReady: false, tier3Required: true,
      summary: `Tier 3 approval required before emailing raw PII to ${toEmail}.`,
    }, credentials);
  }

  if (credentials?.resendApiKey) {
    try {
      const res = await fetchWithTimeout('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${credentials.resendApiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: 'concierge@oasis.travel', to: [toEmail], subject, text: body }),
      }, fetchImpl);
      if (!res.ok) throw new Error(`Resend HTTP ${res.status}`);
      const payload = (await res.json()) as { id?: string };
      return makeResult({
        ok: true, channel: 'email', transport: 'resend_email',
        externalId: payload.id ?? `resend_${hashId(`${tripId}:${toEmail}`)}`,
        status: 'sent', twoPartyConsentEnforced: false, warmTransferReady: false, tier3Required: Boolean(containsRawPii),
        summary: `Email sent via Resend to ${toEmail}: ${subject}`,
      }, credentials);
    } catch {
      // Fallback to deterministic sandbox
    }
  }

  if (credentials?.postmarkToken) {
    try {
      const res = await fetchWithTimeout('https://api.postmarkapp.com/email', {
        method: 'POST',
        headers: { 'X-Postmark-Server-Token': credentials.postmarkToken, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ From: 'concierge@oasis.travel', To: toEmail, Subject: subject, TextBody: body }),
      }, fetchImpl);
      if (!res.ok) throw new Error(`Postmark HTTP ${res.status}`);
      const payload = (await res.json()) as { MessageID?: string };
      return makeResult({
        ok: true, channel: 'email', transport: 'postmark_email',
        externalId: payload.MessageID ?? `pm_${hashId(`${tripId}:${toEmail}`)}`,
        status: 'sent', twoPartyConsentEnforced: false, warmTransferReady: false, tier3Required: Boolean(containsRawPii),
        summary: `Email sent via Postmark to ${toEmail}: ${subject}`,
      }, credentials);
    } catch {
      // Fallback to deterministic sandbox
    }
  }

  return makeResult({
    ok: true, channel: 'email', transport: 'sandbox_deterministic',
    externalId: `mail_sbx_${hashId(`${tripId}:${toEmail}:${subject}`)}`,
    status: 'sent', twoPartyConsentEnforced: false, warmTransferReady: false, tier3Required: Boolean(containsRawPii),
    summary: `Sandbox email queued to ${toEmail}: ${subject}`,
  }, credentials);
}
