import { createApp } from './app.js';
import { DEFAULT_PORT } from './config/constants.js';

const port = Number(process.env.PORT) || DEFAULT_PORT;

async function startServer() {
  const { app, store } = createApp();
  const seedResult = await store.ensureSeeded();

  const server = app.listen(port, '127.0.0.1', () => {
    console.log(
      `Application API listening on http://127.0.0.1:${port} ` +
        `(working store: ${seedResult.storePath}, records: ${seedResult.count}, seededNow: ${seedResult.seeded})`
    );
  });

  const shutdown = (signal) => {
    console.log(`Received ${signal}, shutting down server...`);
    server.close(() => {
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

startServer().catch((error) => {
  console.error('Failed to start Application API:', error);
  process.exit(1);
});
