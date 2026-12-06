import Resolver from '@forge/resolver';
import { fetchJiraIssue, fetchProjectIssues, postReleaseDecisionComment } from './jiraClient';
import { evaluateShipReadiness } from './scoringEngine';
import {
  getDecisions,
  getSignals,
  saveDecision,
  saveSignal,
  seedDemoSignals,
} from './storage';
import { ingestSignalToTeamworkGraph } from './graphConnector';
import {
  ExternalSignal,
  ProjectReadinessSummary,
  ReleaseDecision,
  SignalStatus,
  Verdict,
} from './types';

const resolver = new Resolver();

resolver.define('getIssueReadiness', async ({ context }) => {
  const issueKey = context?.extension?.issue?.key as string | undefined;
  if (!issueKey) {
    throw new Error('Missing issue key in Forge context.');
  }

  const [issue, decisions, signals] = await Promise.all([
    fetchJiraIssue(issueKey),
    getDecisions(),
    getSignals(),
  ]);

  return evaluateShipReadiness(issue, decisions, signals);
});

resolver.define('recordIssueDecision', async ({ payload, context }) => {
  const issueKey =
    (payload?.issueKey as string | undefined) ||
    (context?.extension?.issue?.key as string | undefined);
  if (!issueKey) {
    throw new Error('Missing issueKey.');
  }

  const verdictRaw = String(payload?.verdict ?? 'GO').toUpperCase();
  const verdict: Verdict =
    verdictRaw === 'HOLD' || verdictRaw === 'CAUTION' || verdictRaw === 'GO'
      ? verdictRaw
      : 'CAUTION';
  const rationale = String(payload?.rationale ?? '').trim() || 'Reviewed via ShipGuard Context.';
  const author = String(payload?.author ?? 'Team Member');
  const projectKey = issueKey.split('-')[0] || 'UNKNOWN';

  let postedToJira = false;
  try {
    postedToJira = await postReleaseDecisionComment(issueKey, verdict, rationale, author);
  } catch (err) {
    console.warn('Comment post failed:', err);
  }

  const decision: ReleaseDecision = {
    id: `dec-${Date.now()}`,
    issueKey,
    projectKey,
    verdict,
    rationale,
    author,
    createdAt: new Date().toISOString(),
    postedToJira,
  };

  await saveDecision(decision);

  const [issue, decisions, signals] = await Promise.all([
    fetchJiraIssue(issueKey),
    getDecisions(),
    getSignals(),
  ]);

  return evaluateShipReadiness(issue, decisions, signals);
});

resolver.define('getProjectReadiness', async ({ context }): Promise<ProjectReadinessSummary> => {
  const projectKey = context?.extension?.project?.key as string | undefined;
  if (!projectKey) {
    throw new Error('Missing project key in Forge context.');
  }

  const [issues, decisions, signals] = await Promise.all([
    fetchProjectIssues(projectKey, 25),
    getDecisions(),
    getSignals(),
  ]);

  const reports = issues
    .map((issue) => evaluateShipReadiness(issue, decisions, signals))
    .sort((a, b) => a.score - b.score);

  const averageScore =
    reports.length > 0
      ? Math.round(reports.reduce((sum, r) => sum + r.score, 0) / reports.length)
      : 100;

  return {
    projectKey,
    averageScore,
    goCount: reports.filter((r) => r.verdict === 'GO').length,
    cautionCount: reports.filter((r) => r.verdict === 'CAUTION').length,
    holdCount: reports.filter((r) => r.verdict === 'HOLD').length,
    issues: reports,
    signals,
    decisions: decisions.filter((d) => d.projectKey === projectKey).slice(0, 10),
    evaluatedAt: new Date().toISOString(),
  };
});

resolver.define('addExternalSignal', async ({ payload, context }) => {
  const projectKey =
    (payload?.projectKey as string | undefined) ||
    (context?.extension?.project?.key as string | undefined);
  const serviceName = String(payload?.serviceName ?? '').trim();
  const environment = String(payload?.environment ?? 'production').trim().toLowerCase();
  const statusRaw = String(payload?.status ?? 'healthy').trim().toLowerCase();
  const status: SignalStatus =
    statusRaw === 'incident' || statusRaw === 'degraded' || statusRaw === 'healthy'
      ? statusRaw
      : 'healthy';
  const summary = String(payload?.summary ?? '').trim();
  const issueKey = payload?.issueKey ? String(payload.issueKey).trim().toUpperCase() : undefined;

  if (!serviceName || !summary) {
    throw new Error('Service name and summary are required.');
  }

  const signal: ExternalSignal = {
    id: `sig-${Date.now()}`,
    serviceName,
    environment,
    status,
    summary,
    issueKey,
    projectKey,
    updatedAt: new Date().toISOString(),
    syncedToTeamworkGraph: false,
  };

  signal.syncedToTeamworkGraph = await ingestSignalToTeamworkGraph(signal);
  await saveSignal(signal);
  return signal;
});

resolver.define('seedDemoContext', async ({ context }) => {
  const projectKey = (context?.extension?.project?.key as string | undefined) || 'DEMO';
  const issues = await fetchProjectIssues(projectKey, 5).catch(() => []);
  const sampleIssueKey = issues[0]?.key;
  const seeded = await seedDemoSignals(projectKey, sampleIssueKey);

  for (const sig of seeded) {
    await ingestSignalToTeamworkGraph(sig);
  }

  return { count: seeded.length, sampleIssueKey: sampleIssueKey ?? null };
});

export const handler = resolver.getDefinitions();
