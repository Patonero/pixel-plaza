import { assertProductionConfig, loadConfig } from './config.js';
import { createPlazaServer } from './app.js';
import { logEvent, postWebhook } from './observability.js';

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

// Log the crash as one JSON line, alert, then exit so Fly restarts the machine.
let crashing = false;
const crash = (kind: 'uncaught_exception' | 'unhandled_rejection', err: unknown) => {
  if (crashing) return;
  crashing = true;
  const error = err instanceof Error ? err : new Error(String(err));
  logEvent(config.isProduction, 'error', 'server_crash', {
    kind,
    message: error.message,
    stack: error.stack?.split('\n').slice(0, 9).join('\n'),
    release: config.appVersion || 'dev',
  });
  const exitTimer = setTimeout(() => process.exit(1), 3_000);
  exitTimer.unref();
  void postWebhook(
    config.alertWebhookUrl,
    `**Server crash** (${kind}, ${config.appVersion || 'dev'}): ${error.message.replace(/`/g, "'").slice(0, 300)}`
  ).finally(() => process.exit(1));
};
process.on('uncaughtException', (err) => crash('uncaught_exception', err));
process.on('unhandledRejection', (reason) => crash('unhandled_rejection', reason));

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
