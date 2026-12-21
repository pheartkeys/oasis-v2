export interface CloudWorkerDescriptor {
  readonly defaultPort: number;
  readonly mode: 'cloud_computer';
  readonly protocolVersion: '2.0.0';
}

export const DEFAULT_CLOUD_WORKER_CONFIG: CloudWorkerDescriptor = {
  defaultPort: 8788,
  mode: 'cloud_computer',
  protocolVersion: '2.0.0',
};

export * from './workerSecurity';
export * from './workerServer';
