import api, { route } from '@forge/api';
import { JiraIssueSnapshot, LinkedIssueRef, SubtaskRef, Verdict } from './types';

function extractAdfTextLength(description: unknown): number {
  if (!description) return 0;
  if (typeof description === 'string') return description.trim().length;
  try {
    const texts: string[] = [];
    const walk = (node: unknown): void => {
      if (!node || typeof node !== 'object') return;
      const obj = node as Record<string, unknown>;
      if (typeof obj.text === 'string') {
        texts.push(obj.text);
      }
      if (Array.isArray(obj.content)) {
        for (const child of obj.content) walk(child);
      }
    };
    walk(description);
    return texts.join(' ').trim().length;
  } catch {
    return 0;
  }
}

export function normalizeJiraIssue(raw: Record<string, any>): JiraIssueSnapshot {
  const fields = raw.fields ?? {};
  const linkedIssues: LinkedIssueRef[] = [];

  if (Array.isArray(fields.issuelinks)) {
    for (const link of fields.issuelinks) {
      const typeName = String(link?.type?.name ?? '').toLowerCase();
      const inward = String(link?.type?.inward ?? '').toLowerCase();
      const outward = String(link?.type?.outward ?? '').toLowerCase();

      if (link.inwardIssue) {
        const isBlocker = inward.includes('blocked by') || typeName.includes('block');
        linkedIssues.push({
          key: String(link.inwardIssue.key ?? ''),
          summary: String(link.inwardIssue.fields?.summary ?? ''),
          status: String(link.inwardIssue.fields?.status?.name ?? 'Unknown'),
          statusCategory: String(link.inwardIssue.fields?.status?.statusCategory?.key ?? ''),
          relationship: isBlocker ? 'blocked_by' : 'relates_to',
        });
      }
      if (link.outwardIssue) {
        const blocksOther = outward.includes('blocks');
        linkedIssues.push({
          key: String(link.outwardIssue.key ?? ''),
          summary: String(link.outwardIssue.fields?.summary ?? ''),
          status: String(link.outwardIssue.fields?.status?.name ?? 'Unknown'),
          statusCategory: String(link.outwardIssue.fields?.status?.statusCategory?.key ?? ''),
          relationship: blocksOther ? 'blocks' : 'relates_to',
        });
      }
    }
  }

  const subtasks: SubtaskRef[] = Array.isArray(fields.subtasks)
    ? fields.subtasks.map((st: any) => {
        const stCat = String(st?.fields?.status?.statusCategory?.key ?? '').toLowerCase();
        const stName = String(st?.fields?.status?.name ?? 'Unknown');
        return {
          key: String(st?.key ?? ''),
          summary: String(st?.fields?.summary ?? ''),
          status: stName,
          done: stCat === 'done' || stName.toLowerCase() === 'done',
        };
      })
    : [];

  return {
    key: String(raw.key ?? ''),
    projectKey: String(fields.project?.key ?? String(raw.key ?? '').split('-')[0] ?? ''),
    summary: String(fields.summary ?? 'Untitled issue'),
    status: String(fields.status?.name ?? 'Unknown'),
    statusCategory: String(fields.status?.statusCategory?.key ?? ''),
    priority: String(fields.priority?.name ?? 'Medium'),
    assigneeName: fields.assignee?.displayName ? String(fields.assignee.displayName) : null,
    descriptionLength: extractAdfTextLength(fields.description),
    labels: Array.isArray(fields.labels) ? fields.labels.map(String) : [],
    updatedAt: String(fields.updated ?? new Date().toISOString()),
    linkedIssues,
    subtasks,
  };
}

export async function fetchJiraIssue(issueKey: string): Promise<JiraIssueSnapshot> {
  const fields = 'summary,status,priority,assignee,issuelinks,subtasks,description,labels,updated,project';
  const response = await api
    .asApp()
    .requestJira(route`/rest/api/3/issue/${issueKey}?fields=${fields}`, {
      headers: { Accept: 'application/json' },
    });

  if (!response.ok) {
    throw new Error(`Failed to fetch Jira issue ${issueKey}: HTTP ${response.status}`);
  }

  const data = (await response.json()) as Record<string, any>;
  return normalizeJiraIssue(data);
}

export async function fetchProjectIssues(
  projectKey: string,
  maxResults = 20
): Promise<JiraIssueSnapshot[]> {
  const jql = `project = "${projectKey}" AND statusCategory != Done ORDER BY updated DESC`;
  const fields = 'summary,status,priority,assignee,issuelinks,subtasks,description,labels,updated,project';
  const response = await api
    .asApp()
    .requestJira(
      route`/rest/api/3/search/jql?jql=${jql}&maxResults=${maxResults}&fields=${fields}`,
      {
        headers: { Accept: 'application/json' },
      }
    );

  if (!response.ok) {
    throw new Error(`Failed to search issues for project ${projectKey}: HTTP ${response.status}`);
  }

  const data = (await response.json()) as { issues?: Record<string, any>[] };
  const issues = Array.isArray(data.issues) ? data.issues : [];
  return issues.map(normalizeJiraIssue);
}

export async function postReleaseDecisionComment(
  issueKey: string,
  verdict: Verdict,
  rationale: string,
  author: string
): Promise<boolean> {
  const body = {
    body: {
      type: 'doc',
      version: 1,
      content: [
        {
          type: 'paragraph',
          content: [
            {
              type: 'text',
              text: `[ShipGuard Context] Release Decision: ${verdict}`,
              marks: [{ type: 'strong' }],
            },
          ],
        },
        {
          type: 'paragraph',
          content: [
            {
              type: 'text',
              text: `Recorded by ${author}: ${rationale}`,
            },
          ],
        },
      ],
    },
  };

  const response = await api
    .asApp()
    .requestJira(route`/rest/api/3/issue/${issueKey}/comment`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });

  return response.ok;
}
