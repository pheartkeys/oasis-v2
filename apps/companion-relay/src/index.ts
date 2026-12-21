export interface CompanionRelayConfig {
  readonly defaultPort: number;
  readonly protocolVersion: '2.0.0';
  readonly supportsLidClosedWatchers: boolean;
}

export const DEFAULT_RELAY_CONFIG: CompanionRelayConfig = {
  defaultPort: 8787,
  protocolVersion: '2.0.0',
  supportsLidClosedWatchers: true,
};

export * from './authRoutes';
export * from './e2eeKeyExchange';
export * from './pushNotificationService';
export * from './relayAuthAndCrypto';
export * from './relayServer';
