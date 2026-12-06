import { describe, expect, it } from 'vitest';
import { buildTeamworkGraphDocument, validateConnection } from '../src/backend/graphConnector';
import type { ExternalSignal } from '../src/backend/types';

describe('Teamwork Graph Connector', () => {
  it('validates demo configuration successfully', async () => {
    const res = await validateConnection({
      name: 'prod-ci',
      configProperties: { sourceName: 'GitHub Actions', apiEndpoint: 'demo' },
    });
    expect(res.success).toBe(true);
  });

  it('rejects missing sourceName with INVALID_CONFIGURATION', async () => {
    const res = await validateConnection({
      name: 'bad',
      configProperties: { sourceName: '' },
    });
    expect(res.success).toBe(false);
    if (!res.success) {
      expect(res.reasonCode).toBe('INVALID_CONFIGURATION');
    }
  });

  it('rejects non-HTTPS external feed URLs', async () => {
    const res = await validateConnection({
      name: 'bad-url',
      configProperties: { sourceName: 'CI', apiEndpoint: 'http://insecure.local/feed' },
    });
    expect(res.success).toBe(false);
  });

  it('builds a valid atlassian:document object for Teamwork Graph', () => {
    const signal: ExternalSignal = {
      id: 'sig-99',
      serviceName: 'checkout-api',
      environment: 'production',
      status: 'degraded',
      summary: 'P95 latency elevated to 640ms',
      issueKey: 'SHIP-42',
      projectKey: 'SHIP',
      updatedAt: '2026-12-06T12:00:00.000Z',
      syncedToTeamworkGraph: false,
    };

    const doc = buildTeamworkGraphDocument(signal);
    expect(doc.schemaVersion).toBe('2.0');
    expect(doc.id).toBe('shipguard-signal-checkout-api-production');
    expect(doc.displayName).toContain('[DEGRADED]');
    expect(doc['atlassian:document'].content.text).toContain('SHIP-42');
    expect(doc['atlassian:document'].labels).toContain('degraded');
  });
});
