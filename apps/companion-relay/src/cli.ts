import { CompanionRelayServer } from './relayServer';

const port = Number(process.env.PORT ?? process.env.OASIS_RELAY_PORT ?? 8787);
const host = process.env.HOST ?? process.env.OASIS_RELAY_HOST ?? '127.0.0.1';
const secret =
  process.env.RELAY_SECRET ?? process.env.OASIS_RELAY_SECRET ?? 'oasis-v2-dev-relay-secret';

const server = new CompanionRelayServer(secret);
const info = await server.start(port, host);
console.log(`[Oasis Companion Relay] listening on ${info.wsUrl} (health: ${info.httpUrl}/health)`);

const shutdown = async () => {
  await server.stop();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
