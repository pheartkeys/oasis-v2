/**
 * Oasis v2 Companion Cloud/WAN Relay Contract (Layer 1 Workspace Scaffold).
 * Full WebSocket/CRDT relay server and QR mobile pairing arrive in Layer 2.
 */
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
