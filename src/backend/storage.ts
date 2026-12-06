import { kvs } from '@forge/kvs';
import { ExternalSignal, ReleaseDecision } from './types';

const DECISIONS_KEY = 'shipguard:decisions:v1';
const SIGNALS_KEY = 'shipguard:signals:v1';
const CONNECTOR_KEY = 'shipguard:connector:v1';

export interface ConnectorState {
  connectionId: string;
  sourceName: string;
  apiEndpoint?: string;
  updatedAt: string;
}

export async function getDecisions(): Promise<ReleaseDecision[]> {
  const stored = await kvs.get<ReleaseDecision[]>(DECISIONS_KEY);
  return Array.isArray(stored) ? stored : [];
}

export async function saveDecision(decision: ReleaseDecision): Promise<ReleaseDecision[]> {
  const existing = await getDecisions();
  const next = [decision, ...existing].slice(0, 100);
  await kvs.set(DECISIONS_KEY, next);
  return next;
}

export async function getSignals(): Promise<ExternalSignal[]> {
  const stored = await kvs.get<ExternalSignal[]>(SIGNALS_KEY);
  return Array.isArray(stored) ? stored : [];
}

export async function saveSignal(signal: ExternalSignal): Promise<ExternalSignal[]> {
  const existing = await getSignals();
  const filtered = existing.filter(
    (s) =>
      !(
        s.serviceName.toLowerCase() === signal.serviceName.toLowerCase() &&
        s.environment.toLowerCase() === signal.environment.toLowerCase()
      )
  );
  const next = [signal, ...filtered].slice(0, 50);
  await kvs.set(SIGNALS_KEY, next);
  return next;
}

export async function getConnectorState(): Promise<ConnectorState | null> {
  const stored = await kvs.get<ConnectorState>(CONNECTOR_KEY);
  return stored ?? null;
}

export async function setConnectorState(state: ConnectorState | null): Promise<void> {
  if (!state) {
    await kvs.delete(CONNECTOR_KEY);
    return;
  }
  await kvs.set(CONNECTOR_KEY, state);
}

export async function seedDemoSignals(projectKey: string, sampleIssueKey?: string): Promise<ExternalSignal[]> {
  const now = new Date().toISOString();
  const demo: ExternalSignal[] = [
    {
      id: `sig-${Date.now()}-1`,
      serviceName: 'checkout-api',
      environment: 'production',
      status: 'degraded',
      summary: 'P95 latency elevated to 640ms (+38%) after schema migration v2.14.',
      projectKey,
      issueKey: sampleIssueKey,
      updatedAt: now,
      syncedToTeamworkGraph: true,
    },
    {
      id: `sig-${Date.now()}-2`,
      serviceName: 'auth-gateway',
      environment: 'staging',
      status: 'healthy',
      summary: 'All 184 integration & security regression tests passed on commit 9f42c1a.',
      projectKey,
      updatedAt: now,
      syncedToTeamworkGraph: true,
    },
    {
      id: `sig-${Date.now()}-3`,
      serviceName: 'billing-worker',
      environment: 'production',
      status: 'healthy',
      summary: 'Zero failed webhook retries in last 24h; error budget 99.96% intact.',
      projectKey,
      updatedAt: now,
      syncedToTeamworkGraph: true,
    },
  ];
  await kvs.set(SIGNALS_KEY, demo);
  return demo;
}
