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

export * from './relayAuthAndCrypto';
export * from './relayServer';
