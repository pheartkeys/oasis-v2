import type { AirlineECredit, IcsBusyWindow } from '../domain/domainTypes';
import type { TelecomConsentPreamble } from '../domain/outboundCommsService';
import type { TripSegment, Vertical } from '../types';

/** Canonical alias matching `tripGraph.ts`'s `IcsBusyWindow`. */
export type CalendarBusyWindow = IcsBusyWindow;

/** Canonical alias matching `orderOrchestrator.ts`'s `AirlineECredit`. */
export type ResidualAirlineECredit = AirlineECredit;

export type InboxProvider = 'gmail' | 'outlook' | 'forwarding_webhook';
export type CalendarProvider = 'google_calendar' | 'apple_caldav';

export interface ConnectedInboxAccount {
  id: string;
  provider: InboxProvider;
  emailAddress: string;
  forwardingAddress: string;
  status: 'connected' | 'sandbox' | 'disconnected';
  lastSyncedAt: number | null;
  ingestedCount: number;
}

export interface InboundBookingEmail {
  id: string;
  from: string;
  subject: string;
  rawBody: string;
  receivedAt: number;
  provider: InboxProvider;
}

export interface ParsedInboundConfirmation {
  emailId: string;
  tripId: string;
  canonicalItemId: string;
  title: string;
  vertical: Vertical;
  location: string;
  confirmationCode: string | null;
  checkIn: string;
  checkOut: string;
  totalUsd: number;
  injectionDetected: boolean;
  strippedDirectives: string[];
  deduplicatedAgainstItemId: string | null;
  segment: TripSegment;
}

export interface ConnectedCalendarAccount {
  id: string;
  provider: CalendarProvider;
  calendarName: string;
  accountEmail: string;
  status: 'connected' | 'sandbox' | 'disconnected';
  twoWayEnabled: boolean;
  lastSyncedAt: number | null;
}

export interface CalendarSyncPushResult {
  ok: boolean;
  provider: CalendarProvider;
  mode: 'live_api' | 'sandbox_deterministic';
  eventId: string;
  segmentId: string;
  title: string;
  startIso: string;
  endIso: string;
  triggeredByAudibleId?: string;
  syncedAt: number;
}

export interface LiveTelecomCredentials {
  twilioAccountSid?: string;
  twilioAuthToken?: string;
  twilioFromNumber?: string;
  livekitSipTrunkId?: string;
  livekitUrl?: string;
  resendApiKey?: string;
  postmarkToken?: string;
}

export interface LiveTelecomDispatchResult {
  ok: boolean;
  channel: 'voice' | 'email';
  transport:
    | 'twilio_voice'
    | 'livekit_sip'
    | 'resend_email'
    | 'postmark_email'
    | 'sandbox_deterministic';
  externalId: string;
  status: string;
  consentPreamble?: TelecomConsentPreamble;
  twoPartyConsentEnforced: boolean;
  warmTransferReady: boolean;
  tier3Required: boolean;
  redactedSummary: string;
  dispatchedAt: number;
}

export interface MemoryHighlightStop {
  segmentId: string;
  itemId: string;
  title: string;
  vertical: Vertical;
  location: string;
  dateRange: string;
  imageUrl: string;
  highlightNote: string;
  effectiveCostUsd: number;
  userRating?: 1 | 2 | 3 | 4 | 5;
}

export interface GroupIouSettlementLink {
  id: string;
  fromUserId: string;
  toUserId: string;
  amountUsd: number;
  currency: string;
  stripeUrl: string;
  venmoUrl: string;
  splitwiseUrl: string;
  settled: boolean;
}

export interface ResidualECreditAlert {
  creditId: string;
  carrier: string;
  amountUsd: number;
  expiresAtIso: string;
  daysRemaining: number;
  urgency: 'critical' | 'warning' | 'nominal';
  travelerUserId: string;
}

export interface TripMemoriesJournal {
  tripId: string;
  tripTitle: string;
  destination: string;
  completedDates: string;
  totalSpendUsd: number;
  effectiveSavingsUsd: number;
  stops: MemoryHighlightStop[];
  iouLinks: GroupIouSettlementLink[];
  eCreditAlerts: ResidualECreditAlert[];
  profileRefinementOptIn: boolean;
  ratingDeltas: Record<string, number>;
  updatedAt: number;
}
