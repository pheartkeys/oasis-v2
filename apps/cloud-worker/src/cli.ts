import { CloudWorkerServer } from './workerServer';

const port = Number(process.env.PORT ?? 8788);
const host = process.env.HOST ?? '127.0.0.1';
const authToken = process.env.CLOUD_WORKER_TOKEN?.trim() || undefined;
const tokensPerMin = Number(process.env.SCOUT_TOKENS_PER_MIN ?? 2400);
const enablePlaywright = process.env.OASIS_CLOUD_PLAYWRIGHT === '1';

const server = new CloudWorkerServer({
  authToken,
  tokensPerMin,
  enablePlaywright,
});

const info = await server.start(port, host);
console.log(`[Oasis Cloud Worker] listening on ${info.httpUrl} (pip ws: ${info.wsUrl}, health: ${info.httpUrl}/health)`);

const shutdown = async () => {
  await server.stop();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
