import { loadConfig } from './config.js';
import { createPlazaServer } from './app.js';

const config = loadConfig();
const server = createPlazaServer(config);

server.httpServer.listen(config.port, () => {
  console.log(`\n✨ PixelPlaza server listening on http://localhost:${config.port}`);
  console.log(
    `   Discord OAuth2: ${
      config.isDiscordConfigured
        ? 'ENABLED'
        : 'not configured yet (Guest Mode active — copy .env.example to .env to enable Discord)'
    }\n`
  );
});

const shutdown = async () => {
  await server.close();
  process.exit(0);
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
