/**
 * Oasis v2 Desktop Electron Shell Metadata (Layer 1 Workspace Scaffold).
 * Full Electron main/preload runtime, node:sqlite store, and .app packaging arrive in Layer 2.
 */
export interface DesktopShellDescriptor {
  readonly appId: string;
  readonly productName: string;
  readonly protocolScheme: string;
  readonly schemaVersion: '2.0.0';
}

export const DESKTOP_SHELL_DESCRIPTOR: DesktopShellDescriptor = {
  appId: 'travel.oasis.v2.desktop',
  productName: 'Oasis',
  protocolScheme: 'oasis',
  schemaVersion: '2.0.0',
};
