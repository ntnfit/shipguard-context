import { describe, expect, it } from 'vitest';
import { evaluateShipReadiness } from '../src/backend/scoringEngine';
import { normalizeJiraIssue } from '../src/backend/jiraClient';
import type { ExternalSignal, JiraIssueSnapshot, ReleaseDecision } from '../src/backend/types';

function makeIssue(overrides: Partial<JiraIssueSnapshot> = {}): JiraIssueSnapshot {
  return {
    key: 'SHIP-42',
    projectKey: 'SHIP',
    summary: 'Roll out idempotent checkout webhook retries',
    status: 'In Review',
    statusCategory: 'indeterminate',
    priority: 'High',
    assigneeName: 'Thanh Nguyen',
    descriptionLength: 240,
    labels: ['checkout-api', 'payments'],
    updatedAt: '2026-12-05T10:00:00.000Z',
    linkedIssues: [],
    subtasks: [
      { key: 'SHIP-43', summary: 'Unit tests', status: 'Done', done: true },
    ],
    ...overrides,
  };
}

describe('evaluateShipReadiness', () => {
  const now = new Date('2026-12-06T12:00:00.000Z');

  it('returns GO with high score when all checks pass', () => {
    const report = evaluateShipReadiness(makeIssue(), [], [], now);
    expect(report.score).toBe(100);
    expect(report.verdict).toBe('GO');
    expect(report.riskFactors).toHaveLength(0);
    expect(report.checklist.filter((c) => c.passed).length).toBe(4);
  });

  it('forces HOLD when an active incident signal matches the service label', () => {
    const signals: ExternalSignal[] = [
      {
        id: 'sig-1',
        serviceName: 'checkout-api',
        environment: 'production',
        status: 'incident',
        summary: '5xx spike 12% in us-east-1',
        updatedAt: now.toISOString(),
        syncedToTeamworkGraph: true,
      },
    ];
    const report = evaluateShipReadiness(makeIssue(), [], signals, now);
    expect(report.verdict).toBe('HOLD');
    expect(report.score).toBe(65);
    expect(report.riskFactors.some((r) => r.id === 'active-incident')).toBe(true);
  });

  it('penalizes unresolved blocking issues and open subtasks', () => {
    const issue = makeIssue({
      linkedIssues: [
        {
          key: 'SHIP-10',
          summary: 'Fix DB deadlock',
          status: 'In Progress',
          statusCategory: 'indeterminate',
          relationship: 'blocked_by',
        },
      ],
      subtasks: [
        { key: 'SHIP-44', summary: 'Canary alert rule', status: 'To Do', done: false },
        { key: 'SHIP-45', summary: 'Rollback test', status: 'In Progress', done: false },
      ],
    });
    const report = evaluateShipReadiness(issue, [], [], now);
    expect(report.score).toBe(52);
    expect(report.verdict).toBe('CAUTION');
    expect(report.riskFactors.map((r) => r.id)).toContain('open-blockers');
    expect(report.riskFactors.map((r) => r.id)).toContain('open-subtasks');
  });

  it('honors latest HOLD decision over earlier GO decision', () => {
    const decisions: ReleaseDecision[] = [
      {
        id: 'd1',
        issueKey: 'SHIP-42',
        projectKey: 'SHIP',
        verdict: 'GO',
        rationale: 'Staging passed',
        author: 'Alice',
        createdAt: '2026-12-05T08:00:00.000Z',
        postedToJira: true,
      },
      {
        id: 'd2',
        issueKey: 'SHIP-42',
        projectKey: 'SHIP',
        verdict: 'HOLD',
        rationale: 'Waiting on legal sign-off for EU VAT change',
        author: 'Bob',
        createdAt: '2026-12-06T09:00:00.000Z',
        postedToJira: true,
      },
    ];
    const report = evaluateShipReadiness(makeIssue(), decisions, [], now);
    expect(report.verdict).toBe('HOLD');
    expect(report.score).toBeLessThanOrEqual(35);
    expect(report.recentDecisions[0].id).toBe('d2');
  });

  it('normalizes raw Jira REST API v3 issue payload with ADF description', () => {
    const normalized = normalizeJiraIssue({
      key: 'ENG-7',
      fields: {
        project: { key: 'ENG' },
        summary: 'Migrate auth tokens',
        status: { name: 'In Progress', statusCategory: { key: 'indeterminate' } },
        priority: { name: 'Highest' },
        assignee: { displayName: 'Thanh' },
        description: {
          type: 'doc',
          version: 1,
          content: [
            {
              type: 'paragraph',
              content: [{ type: 'text', text: 'Detailed migration plan with rollback checklist and metrics.' }],
            },
          ],
        },
        labels: ['auth-gateway'],
        updated: '2026-12-06T00:00:00.000Z',
        issuelinks: [
          {
            type: { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
            inwardIssue: {
              key: 'ENG-3',
              fields: {
                summary: 'Rotate signing key',
                status: { name: 'To Do', statusCategory: { key: 'new' } },
              },
            },
          },
        ],
        subtasks: [],
      },
    });

    expect(normalized.key).toBe('ENG-7');
    expect(normalized.descriptionLength).toBeGreaterThan(40);
    expect(normalized.linkedIssues).toHaveLength(1);
    expect(normalized.linkedIssues[0].relationship).toBe('blocked_by');
  });
});
