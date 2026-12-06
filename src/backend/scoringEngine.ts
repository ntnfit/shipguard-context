import {
  ChecklistItem,
  ExternalSignal,
  JiraIssueSnapshot,
  ReleaseDecision,
  RiskFactor,
  ShipReadinessReport,
  Verdict,
} from './types';

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(value)));
}

function isDoneCategory(category: string, status: string): boolean {
  const cat = category.toLowerCase();
  const st = status.toLowerCase();
  return cat === 'done' || st === 'done' || st === 'closed' || st === 'resolved';
}

export function evaluateShipReadiness(
  issue: JiraIssueSnapshot,
  decisions: ReleaseDecision[],
  signals: ExternalSignal[],
  now: Date = new Date()
): ShipReadinessReport {
  let score = 100;
  const riskFactors: RiskFactor[] = [];

  const openBlockers = issue.linkedIssues.filter(
    (link) =>
      link.relationship === 'blocked_by' &&
      !isDoneCategory(link.statusCategory, link.status)
  );

  if (openBlockers.length > 0) {
    const penalty = Math.min(50, openBlockers.length * 28);
    score -= penalty;
    riskFactors.push({
      id: 'open-blockers',
      category: 'dependencies',
      severity: 'critical',
      title: `${openBlockers.length} unresolved blocking issue${openBlockers.length > 1 ? 's' : ''}`,
      detail: openBlockers.map((b) => `${b.key} (${b.status}): ${b.summary}`).join('; '),
      impact: -penalty,
      remediation: `Resolve or decouple ${openBlockers.map((b) => b.key).join(', ')} before shipping.`,
    });
  }

  const openSubtasks = issue.subtasks.filter((s) => !s.done);
  if (openSubtasks.length > 0) {
    const penalty = Math.min(30, openSubtasks.length * 10);
    score -= penalty;
    riskFactors.push({
      id: 'open-subtasks',
      category: 'subtasks',
      severity: openSubtasks.length >= 3 ? 'high' : 'medium',
      title: `${openSubtasks.length} incomplete sub-task${openSubtasks.length > 1 ? 's' : ''}`,
      detail: openSubtasks.map((s) => `${s.key} (${s.status})`).join(', '),
      impact: -penalty,
      remediation: 'Finish remaining sub-tasks or move non-essential work to a follow-up ticket.',
    });
  }

  const relatedSignals = signals.filter(
    (sig) =>
      (sig.issueKey && sig.issueKey.toUpperCase() === issue.key.toUpperCase()) ||
      (sig.projectKey && sig.projectKey.toUpperCase() === issue.projectKey.toUpperCase()) ||
      issue.labels.some((lbl) => lbl.toLowerCase() === sig.serviceName.toLowerCase())
  );

  const activeIncidents = relatedSignals.filter((s) => s.status === 'incident');
  const degradedSignals = relatedSignals.filter((s) => s.status === 'degraded');

  if (activeIncidents.length > 0) {
    const penalty = 35;
    score -= penalty;
    riskFactors.push({
      id: 'active-incident',
      category: 'signals',
      severity: 'critical',
      title: `Active production/service incident (${activeIncidents.map((s) => s.serviceName).join(', ')})`,
      detail: activeIncidents.map((s) => `[${s.environment}] ${s.serviceName}: ${s.summary}`).join('; '),
      impact: -penalty,
      remediation: 'Freeze release until the incident is mitigated and signal status returns to healthy.',
    });
  } else if (degradedSignals.length > 0) {
    const penalty = 18;
    score -= penalty;
    riskFactors.push({
      id: 'degraded-signal',
      category: 'signals',
      severity: 'high',
      title: `Degraded deployment signal (${degradedSignals.map((s) => s.serviceName).join(', ')})`,
      detail: degradedSignals.map((s) => `[${s.environment}] ${s.serviceName}: ${s.summary}`).join('; '),
      impact: -penalty,
      remediation: 'Verify staging smoke tests and error budgets before promoting to production.',
    });
  }

  const highPriority = ['highest', 'high', 'critical', 'blocker'].includes(
    issue.priority.toLowerCase()
  );
  if (!issue.assigneeName) {
    const penalty = highPriority ? 18 : 10;
    score -= penalty;
    riskFactors.push({
      id: 'unassigned',
      category: 'ownership',
      severity: highPriority ? 'high' : 'medium',
      title: 'No release owner assigned',
      detail: `Issue ${issue.key} (${issue.priority} priority) has no assignee.`,
      impact: -penalty,
      remediation: 'Assign an engineer responsible for rollout monitoring and rollback.',
    });
  }

  if (issue.descriptionLength < 40) {
    const penalty = 8;
    score -= penalty;
    riskFactors.push({
      id: 'thin-context',
      category: 'context',
      severity: 'low',
      title: 'Minimal acceptance criteria / context',
      detail: 'Issue description is empty or very short (< 40 characters).',
      impact: -penalty,
      remediation: 'Document rollback plan, verification steps, or link an Architecture Decision Record.',
    });
  }

  const updatedMs = Date.parse(issue.updatedAt);
  if (!Number.isNaN(updatedMs)) {
    const staleDays = Math.floor((now.getTime() - updatedMs) / (1000 * 60 * 60 * 24));
    if (staleDays >= 14 && !isDoneCategory(issue.statusCategory, issue.status)) {
      const penalty = 10;
      score -= penalty;
      riskFactors.push({
        id: 'stale-issue',
        category: 'context',
        severity: 'medium',
        title: `Stale context (${staleDays} days since last update)`,
        detail: `No updates recorded on ${issue.key} for ${staleDays} days.`,
        impact: -penalty,
        remediation: 'Confirm requirements and target branch are still up to date before shipping.',
      });
    }
  }

  const issueDecisions = decisions
    .filter((d) => d.issueKey.toUpperCase() === issue.key.toUpperCase())
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

  const latestDecision = issueDecisions[0];
  let forcedHold = false;

  if (latestDecision) {
    if (latestDecision.verdict === 'HOLD') {
      forcedHold = true;
      score = Math.min(score, 35);
      riskFactors.push({
        id: 'decision-hold',
        category: 'governance',
        severity: 'critical',
        title: `Explicit HOLD decision recorded by ${latestDecision.author}`,
        detail: latestDecision.rationale,
        impact: -25,
        remediation: 'Address the HOLD rationale and record a new GO decision when cleared.',
      });
    } else if (latestDecision.verdict === 'CAUTION') {
      score -= 8;
      riskFactors.push({
        id: 'decision-caution',
        category: 'governance',
        severity: 'medium',
        title: `CAUTION sign-off recorded by ${latestDecision.author}`,
        detail: latestDecision.rationale,
        impact: -8,
        remediation: 'Follow the mitigation steps noted in the CAUTION decision.',
      });
    } else if (latestDecision.verdict === 'GO') {
      score += 8;
      riskFactors.push({
        id: 'decision-go',
        category: 'governance',
        severity: 'positive',
        title: `GO sign-off recorded by ${latestDecision.author}`,
        detail: latestDecision.rationale,
        impact: 8,
        remediation: 'Proceed with standard rollout monitoring.',
      });
    }
  }

  const finalScore = clamp(score, 0, 100);

  let verdict: Verdict = 'GO';
  if (forcedHold || activeIncidents.length > 0 || finalScore < 50) {
    verdict = 'HOLD';
  } else if (finalScore < 78 || openBlockers.length > 0 || degradedSignals.length > 0) {
    verdict = 'CAUTION';
  }

  const checklist: ChecklistItem[] = [
    {
      id: 'chk-blockers',
      label: 'Zero open blocking issues',
      passed: openBlockers.length === 0,
      detail:
        openBlockers.length === 0
          ? 'No unresolved blockers linked.'
          : `${openBlockers.length} blocker(s): ${openBlockers.map((b) => b.key).join(', ')}`,
    },
    {
      id: 'chk-subtasks',
      label: 'All sub-tasks completed',
      passed: openSubtasks.length === 0,
      detail:
        openSubtasks.length === 0
          ? issue.subtasks.length > 0
            ? `All ${issue.subtasks.length} sub-tasks done.`
            : 'No open sub-tasks.'
          : `${openSubtasks.length} of ${issue.subtasks.length} sub-tasks still open.`,
    },
    {
      id: 'chk-signals',
      label: 'Deployment & service signals healthy',
      passed: activeIncidents.length === 0 && degradedSignals.length === 0,
      detail:
        activeIncidents.length > 0
          ? `${activeIncidents.length} active incident signal(s).`
          : degradedSignals.length > 0
            ? `${degradedSignals.length} degraded signal(s).`
            : relatedSignals.length > 0
              ? `${relatedSignals.length} healthy signal(s) synced via Teamwork Graph.`
              : 'No degraded external signals reported.',
    },
    {
      id: 'chk-owner',
      label: 'Release owner assigned',
      passed: Boolean(issue.assigneeName),
      detail: issue.assigneeName ? `Assigned to ${issue.assigneeName}.` : 'Unassigned.',
    },
    {
      id: 'chk-decision',
      label: 'Release decision logged',
      passed: Boolean(latestDecision && latestDecision.verdict !== 'HOLD'),
      detail: latestDecision
        ? `Latest: ${latestDecision.verdict} by ${latestDecision.author}.`
        : 'No explicit release decision logged yet.',
    },
  ];

  return {
    issueKey: issue.key,
    summary: issue.summary,
    status: issue.status,
    priority: issue.priority,
    assigneeName: issue.assigneeName,
    score: finalScore,
    verdict,
    riskFactors,
    checklist,
    recentDecisions: issueDecisions.slice(0, 5),
    relatedSignals,
    evaluatedAt: now.toISOString(),
  };
}
