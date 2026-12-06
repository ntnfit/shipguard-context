import { fetchJiraIssue, fetchProjectIssues, postReleaseDecisionComment } from './jiraClient';
import { evaluateShipReadiness } from './scoringEngine';
import { getDecisions, getSignals, saveDecision, saveSignal } from './storage';
import { ingestSignalToTeamworkGraph } from './graphConnector';
import { ExternalSignal, ReleaseDecision, SignalStatus, Verdict } from './types';

function normalizeVerdict(raw: unknown): Verdict {
  const val = String(raw ?? '').trim().toUpperCase();
  if (val === 'HOLD' || val === 'CAUTION' || val === 'GO') return val;
  return 'CAUTION';
}

function normalizeSignalStatus(raw: unknown): SignalStatus {
  const val = String(raw ?? '').trim().toLowerCase();
  if (val === 'incident' || val === 'degraded' || val === 'healthy') return val;
  return 'degraded';
}

export const analyzeShipReadiness = async (payload: { issueKey?: string }) => {
  const issueKey = String(payload?.issueKey ?? '').trim().toUpperCase();
  if (!issueKey) {
    return { error: 'issueKey is required (for example PROJ-42).' };
  }

  const [issue, decisions, signals] = await Promise.all([
    fetchJiraIssue(issueKey),
    getDecisions(),
    getSignals(),
  ]);

  const report = evaluateShipReadiness(issue, decisions, signals);
  return {
    issueKey: report.issueKey,
    summary: report.summary,
    score: report.score,
    verdict: report.verdict,
    riskFactors: report.riskFactors,
    checklist: report.checklist,
    recentDecisions: report.recentDecisions,
    relatedSignals: report.relatedSignals,
  };
};

export const findContextBlockers = async (payload: { projectKey?: string }) => {
  const projectKey = String(payload?.projectKey ?? '').trim().toUpperCase();
  if (!projectKey) {
    return { error: 'projectKey is required (for example PROJ).' };
  }

  const [issues, decisions, signals] = await Promise.all([
    fetchProjectIssues(projectKey, 20),
    getDecisions(),
    getSignals(),
  ]);

  const reports = issues
    .map((issue) => evaluateShipReadiness(issue, decisions, signals))
    .sort((a, b) => a.score - b.score);

  const highRisk = reports.filter((r) => r.verdict !== 'GO');
  const averageScore =
    reports.length > 0
      ? Math.round(reports.reduce((acc, r) => acc + r.score, 0) / reports.length)
      : 100;

  return {
    projectKey,
    totalEvaluated: reports.length,
    averageScore,
    holdCount: reports.filter((r) => r.verdict === 'HOLD').length,
    cautionCount: reports.filter((r) => r.verdict === 'CAUTION').length,
    goCount: reports.filter((r) => r.verdict === 'GO').length,
    topRisks: highRisk.slice(0, 8).map((r) => ({
      issueKey: r.issueKey,
      summary: r.summary,
      score: r.score,
      verdict: r.verdict,
      topRisk: r.riskFactors[0]?.title ?? 'Review required',
    })),
    activeSignals: signals.filter((s) => s.status !== 'healthy'),
  };
};

export const logReleaseDecision = async (payload: {
  issueKey?: string;
  verdict?: string;
  rationale?: string;
  author?: string;
}) => {
  const issueKey = String(payload?.issueKey ?? '').trim().toUpperCase();
  const rationale = String(payload?.rationale ?? '').trim();
  if (!issueKey || !rationale) {
    return { error: 'Both issueKey and rationale are required.' };
  }

  const verdict = normalizeVerdict(payload?.verdict);
  const author = String(payload?.author ?? 'ShipGuard Rovo Advisor');
  const projectKey = issueKey.split('-')[0] || 'UNKNOWN';

  let postedToJira = false;
  try {
    postedToJira = await postReleaseDecisionComment(issueKey, verdict, rationale, author);
  } catch (err) {
    console.warn('Could not post audit comment to Jira:', err);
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
  return {
    saved: true,
    decision,
  };
};

export const syncExternalSignal = async (payload: {
  serviceName?: string;
  environment?: string;
  status?: string;
  summary?: string;
  issueKey?: string;
  projectKey?: string;
}) => {
  const serviceName = String(payload?.serviceName ?? '').trim();
  const environment = String(payload?.environment ?? 'production').trim().toLowerCase();
  const summary = String(payload?.summary ?? '').trim();

  if (!serviceName || !summary) {
    return { error: 'serviceName and summary are required.' };
  }

  const issueKey = payload?.issueKey ? String(payload.issueKey).trim().toUpperCase() : undefined;
  const projectKey =
    payload?.projectKey
      ? String(payload.projectKey).trim().toUpperCase()
      : issueKey
        ? issueKey.split('-')[0]
        : undefined;

  const signal: ExternalSignal = {
    id: `sig-${Date.now()}`,
    serviceName,
    environment,
    status: normalizeSignalStatus(payload?.status),
    summary,
    issueKey,
    projectKey,
    updatedAt: new Date().toISOString(),
    syncedToTeamworkGraph: false,
  };

  signal.syncedToTeamworkGraph = await ingestSignalToTeamworkGraph(signal);
  await saveSignal(signal);

  return {
    saved: true,
    syncedToTeamworkGraph: signal.syncedToTeamworkGraph,
    signal,
  };
};
