import { assertProductionConfig, loadConfig } from './config.js';
import { createPlazaServer } from './app.js';

const config = loadConfig();
assertProductionConfig(config);

const host = config.host || '0.0.0.0';
const server = createPlazaServer(config);

server.httpServer.listen(config.port, host, () => {
  if (config.isProduction) {
    console.log(
      JSON.stringify({
        ts: new Date().toISOString(),
        level: 'info',
        event: 'server_started',
        host,
        port: config.port,
        databasePath: config.databasePath,
        discordConfigured: config.isDiscordConfigured,
      })
    );
  } else {
    console.log(`\n✨ PixelPlaza server listening on http://localhost:${config.port}`);
    console.log(
      `   Discord OAuth2: ${
        config.isDiscordConfigured
          ? 'ENABLED'
          : 'not configured yet (Guest Mode active — copy .env.example to .env to enable Discord)'
      }\n`
    );
  }
});

let shuttingDown = false;

const shutdown = async (signal: NodeJS.Signals) => {
  if (shuttingDown) return;
  shuttingDown = true;

  if (config.isProduction) {
    console.log(
      JSON.stringify({
        ts: new Date().toISOString(),
        level: 'info',
        event: 'server_shutdown_start',
        signal,
      })
    );
  } else {
    console.log(`\nShutting down PixelPlaza (${signal})...`);
  }

  const forceExitTimer = setTimeout(() => {
    if (config.isProduction) {
      console.error(
        JSON.stringify({
          ts: new Date().toISOString(),
          level: 'error',
          event: 'server_shutdown_timeout',
          signal,
        })
      );
    } else {
      console.error('Shutdown timed out after 5s; forcing exit.');
    }
    process.exit(1);
  }, 5_000);
  forceExitTimer.unref();

  try {
    await server.close();
    clearTimeout(forceExitTimer);
    if (config.isProduction) {
      console.log(
        JSON.stringify({
          ts: new Date().toISOString(),
          level: 'info',
          event: 'server_shutdown_complete',
          signal,
        })
      );
    }
    process.exit(0);
  } catch (err) {
    clearTimeout(forceExitTimer);
    if (config.isProduction) {
      console.error(
        JSON.stringify({
          ts: new Date().toISOString(),
          level: 'error',
          event: 'server_shutdown_error',
          signal,
          error: err instanceof Error ? err.message : String(err),
        })
      );
    } else {
      console.error('Error during shutdown:', err);
    }
    process.exit(1);
  }
};

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
