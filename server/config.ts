import 'dotenv/config';

/** Deepways crawl (#382, DEEPWAYS env): off, admins only, or everyone */
export type DeepwaysFlag = 'off' | 'admin' | 'on';

export const DEFAULT_DEV_SESSION_SECRET = 'pixel-plaza-dev-secret-change-in-production';

export interface AppConfig {
  port: number;
  host?: string;
  clientOrigin: string;
  sessionSecret: string;
  databasePath: string;
  discordClientId: string;
  discordClientSecret: string;
  discordRedirectUri: string;
  isDiscordConfigured: boolean;
  isProduction: boolean;
  metricsToken?: string;
  /** Map publish token (#335): `npm run maps:push`; grants the map routes only. Under 32 characters = off */
  mapsApiToken?: string;
  feedbackWebhookUrl?: string;
  /** Discord webhook for new error fingerprints and crashes */
  alertWebhookUrl?: string;
  /** Release tag (APP_VERSION, set by the deploy workflow) */
  appVersion?: string;
  /** Internal user ids allowed into /admin (ADMIN_USER_IDS, comma-separated) */
  adminUserIds?: string[];
  /** Optional Grafana dashboard link shown on /admin */
  grafanaUrl?: string;
  /** Dev only (`npm run dev` or MAPS_WRITE_REPO=1; ignored in production): published maps also write shared/maps/*.json (#247, #335) */
  mapsWriteRepo?: boolean;
  /** Absent = off */
  deepways?: DeepwaysFlag;
}

const LOOPBACK_HOSTS = ['127.0.0.1', 'localhost', '::1'];

/** The built-in default and the .env.example placeholder are both public. */
function isPublicSecret(secret: string): boolean {
  return secret === DEFAULT_DEV_SESSION_SECRET || secret.includes('change-me');
}

export function assertProductionConfig(config: AppConfig): void {
  // The default secret is public: anyone who can reach the port could forge admin cookies (#86).
  if (isPublicSecret(config.sessionSecret) && !LOOPBACK_HOSTS.includes(config.host ?? '0.0.0.0')) {
    throw new Error('Default SESSION_SECRET only works with HOST=127.0.0.1. Set SESSION_SECRET in .env.');
  }
  if (!config.isProduction) return;
  if (
    !config.sessionSecret ||
    config.sessionSecret === DEFAULT_DEV_SESSION_SECRET ||
    config.sessionSecret.includes('change-me') ||
    config.sessionSecret.length < 16
  ) {
    throw new Error(
      'Invalid SESSION_SECRET for production. Set a random SESSION_SECRET (>= 16 chars) via flyctl secrets set.'
    );
  }
}

export function loadConfig(): AppConfig {
  const port = Number(process.env.PORT || 3001);
  const sessionSecret = (process.env.SESSION_SECRET || DEFAULT_DEV_SESSION_SECRET).trim();
  const host = (
    process.env.HOST || (isPublicSecret(sessionSecret) ? '127.0.0.1' : '0.0.0.0')
  ).trim();
  const clientOrigin = (process.env.CLIENT_ORIGIN || 'http://localhost:5173').replace(/\/$/, '');
  const databasePath = (process.env.DATABASE_PATH || 'data/pixel-plaza.sqlite').trim();
  const discordClientId = (process.env.DISCORD_CLIENT_ID || '').trim();
  const discordClientSecret = (process.env.DISCORD_CLIENT_SECRET || '').trim();
  const discordRedirectUri = (
    process.env.DISCORD_REDIRECT_URI || `http://localhost:${port}/api/auth/discord/callback`
  ).trim();
  const metricsToken = (process.env.METRICS_TOKEN || '').trim();
  const mapsApiToken = (process.env.MAPS_API_TOKEN || '').trim();
  const feedbackWebhookUrl = (process.env.FEEDBACK_WEBHOOK_URL || '').trim();
  const alertWebhookUrl = (process.env.ALERT_WEBHOOK_URL || '').trim();
  const appVersion = (process.env.APP_VERSION || 'dev').trim();
  const adminUserIds = (process.env.ADMIN_USER_IDS || '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean);
  const grafanaUrl = (process.env.GRAFANA_URL || '').trim();
  const deepwaysEnv = (process.env.DEEPWAYS || '').trim();

  return {
    port,
    host,
    clientOrigin,
    sessionSecret,
    databasePath,
    discordClientId,
    discordClientSecret,
    discordRedirectUri,
    isDiscordConfigured: Boolean(discordClientId && discordClientSecret),
    isProduction: process.env.NODE_ENV === 'production',
    metricsToken,
    ...(mapsApiToken.length >= 32 ? { mapsApiToken } : {}),
    feedbackWebhookUrl,
    alertWebhookUrl,
    appVersion,
    adminUserIds,
    grafanaUrl,
    deepways: deepwaysEnv === 'on' || deepwaysEnv === 'admin' ? deepwaysEnv : 'off',
    mapsWriteRepo: process.env.NODE_ENV !== 'production' && (process.env.MAPS_WRITE_REPO === '1' || process.argv.includes('--maps-write-repo')),
  };
}
