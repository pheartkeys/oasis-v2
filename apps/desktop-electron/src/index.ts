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

export * from './sqliteMigrations';
export * from './sqliteStore';
export * from './authVaultStore';
export * from './connectorsFleetStore';
export * from './connectors/connectorsIpcHandlers';
export * from './digitalLifeStore';
export * from './telecom/telecomIpcHandlers';
export * from './marketplaceStore';
export * from './marketplace/marketplaceIpcHandlers';
export * from './consentOnboardingStore';
export * from './consent/consentIpcHandlers';
