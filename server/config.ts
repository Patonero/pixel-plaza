import 'dotenv/config';

export interface AppConfig {
  port: number;
  clientOrigin: string;
  sessionSecret: string;
  databasePath: string;
  discordClientId: string;
  discordClientSecret: string;
  discordRedirectUri: string;
  isDiscordConfigured: boolean;
  isProduction: boolean;
}

export function loadConfig(): AppConfig {
  const port = Number(process.env.PORT || 3001);
  const clientOrigin = (process.env.CLIENT_ORIGIN || 'http://localhost:5173').replace(/\/$/, '');
  const sessionSecret =
    process.env.SESSION_SECRET || 'pixel-plaza-dev-secret-change-in-production';
  const databasePath = (process.env.DATABASE_PATH || 'data/pixel-plaza.sqlite').trim();
  const discordClientId = (process.env.DISCORD_CLIENT_ID || '').trim();
  const discordClientSecret = (process.env.DISCORD_CLIENT_SECRET || '').trim();
  const discordRedirectUri = (
    process.env.DISCORD_REDIRECT_URI || `http://localhost:${port}/api/auth/discord/callback`
  ).trim();

  return {
    port,
    clientOrigin,
    sessionSecret,
    databasePath,
    discordClientId,
    discordClientSecret,
    discordRedirectUri,
    isDiscordConfigured: Boolean(discordClientId && discordClientSecret),
    isProduction: process.env.NODE_ENV === 'production',
  };
}
