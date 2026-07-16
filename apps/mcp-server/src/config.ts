export interface ServerConfig {
  apiBaseUrl: string;
  accessToken: string;
  clientId: string;
  timeoutMs: number;
}

export class ConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConfigurationError';
  }
}

function required(env: NodeJS.ProcessEnv, name: string): string {
  const value = env[name]?.trim();
  if (!value) throw new ConfigurationError(`${name} is required`);
  return value;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  const rawBaseUrl = required(env, 'DSTASKER_API_BASE_URL');
  let apiBaseUrl: string;
  try {
    const url = new URL(rawBaseUrl);
    if (!['http:', 'https:'].includes(url.protocol)) {
      throw new ConfigurationError('DSTASKER_API_BASE_URL must use http or https');
    }
    if (url.protocol === 'http:' && !isLoopbackHost(url.hostname)) {
      throw new ConfigurationError(
        'DSTASKER_API_BASE_URL must use HTTPS unless it targets loopback',
      );
    }
    apiBaseUrl = url.toString().replace(/\/$/, '');
  } catch (error) {
    if (error instanceof ConfigurationError) throw error;
    throw new ConfigurationError('DSTASKER_API_BASE_URL must be a valid URL');
  }

  const rawTimeout = env.DSTASKER_TIMEOUT_MS?.trim();
  const timeoutMs = rawTimeout ? Number(rawTimeout) : 15_000;
  if (!Number.isInteger(timeoutMs) || timeoutMs < 100 || timeoutMs > 120_000) {
    throw new ConfigurationError('DSTASKER_TIMEOUT_MS must be an integer between 100 and 120000');
  }

  return {
    apiBaseUrl,
    accessToken: required(env, 'DSTASKER_ACCESS_TOKEN'),
    clientId: env.DSTASKER_CLIENT_ID?.trim() || 'dstasker-agent-gateway-local',
    timeoutMs,
  };
}

function isLoopbackHost(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
}
