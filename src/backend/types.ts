export type Verdict = 'GO' | 'CAUTION' | 'HOLD';

export type SignalStatus = 'healthy' | 'degraded' | 'incident';

export type RiskSeverity = 'critical' | 'high' | 'medium' | 'low' | 'positive';

export interface LinkedIssueRef {
  key: string;
  summary: string;
  status: string;
  statusCategory: string;
  relationship: 'blocked_by' | 'blocks' | 'relates_to';
}

export interface SubtaskRef {
  key: string;
  summary: string;
  status: string;
  done: boolean;
}

export interface JiraIssueSnapshot {
  key: string;
  projectKey: string;
  summary: string;
  status: string;
  statusCategory: string;
  priority: string;
  assigneeName: string | null;
  descriptionLength: number;
  labels: string[];
  updatedAt: string;
  linkedIssues: LinkedIssueRef[];
  subtasks: SubtaskRef[];
}

export interface ReleaseDecision {
  id: string;
  issueKey: string;
  projectKey: string;
  verdict: Verdict;
  rationale: string;
  author: string;
  createdAt: string;
  postedToJira: boolean;
}

export interface ExternalSignal {
  id: string;
  serviceName: string;
  environment: string;
  status: SignalStatus;
  summary: string;
  issueKey?: string;
  projectKey?: string;
  updatedAt: string;
  syncedToTeamworkGraph: boolean;
}

export interface RiskFactor {
  id: string;
  category: 'dependencies' | 'subtasks' | 'signals' | 'governance' | 'ownership' | 'context';
  severity: RiskSeverity;
  title: string;
  detail: string;
  impact: number;
  remediation: string;
}

export interface ChecklistItem {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface ShipReadinessReport {
  issueKey: string;
  summary: string;
  status: string;
  priority: string;
  assigneeName: string | null;
  score: number;
  verdict: Verdict;
  riskFactors: RiskFactor[];
  checklist: ChecklistItem[];
  recentDecisions: ReleaseDecision[];
  relatedSignals: ExternalSignal[];
  evaluatedAt: string;
}

export interface ProjectReadinessSummary {
  projectKey: string;
  averageScore: number;
  goCount: number;
  cautionCount: number;
  holdCount: number;
  issues: ShipReadinessReport[];
  signals: ExternalSignal[];
  decisions: ReleaseDecision[];
  evaluatedAt: string;
}
