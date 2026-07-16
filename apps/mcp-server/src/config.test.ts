import { describe, expect, it } from 'vitest';

import { ConfigurationError, loadConfig } from './config.js';

describe('loadConfig', () => {
  it('loads a valid environment without exposing the token in errors', () => {
    expect(
      loadConfig({
        DSTASKER_API_BASE_URL: 'https://api.example.test/api/v1/',
        DSTASKER_ACCESS_TOKEN: 'local-test-token',
        DSTASKER_CLIENT_ID: 'test-client',
      }),
    ).toEqual({
      apiBaseUrl: 'https://api.example.test/api/v1',
      accessToken: 'local-test-token',
      clientId: 'test-client',
      timeoutMs: 15_000,
    });
  });

  it('rejects missing credentials with a safe message', () => {
    expect(() =>
      loadConfig({ DSTASKER_API_BASE_URL: 'https://api.example.test/api/v1' }),
    ).toThrowError(new ConfigurationError('DSTASKER_ACCESS_TOKEN is required'));
  });

  it('rejects plaintext HTTP for non-loopback API hosts', () => {
    expect(() =>
      loadConfig({
        DSTASKER_API_BASE_URL: 'http://api.example.test/api/v1',
        DSTASKER_ACCESS_TOKEN: 'local-test-token',
      }),
    ).toThrowError(
      new ConfigurationError(
        'DSTASKER_API_BASE_URL must use HTTPS unless it targets loopback',
      ),
    );
  });
});
