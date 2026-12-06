import React, { useCallback, useEffect, useState } from 'react';
import ForgeReconciler, {
  Box,
  Button,
  ButtonGroup,
  DynamicTable,
  Heading,
  Inline,
  Lozenge,
  SectionMessage,
  Spinner,
  Stack,
  Strong,
  Text,
  Textfield,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import type { ProjectReadinessSummary, SignalStatus, Verdict } from '../backend/types';

function verdictAppearance(verdict: Verdict): 'success' | 'moved' | 'removed' {
  if (verdict === 'GO') return 'success';
  if (verdict === 'CAUTION') return 'moved';
  return 'removed';
}

function signalAppearance(status: SignalStatus): 'success' | 'moved' | 'removed' {
  if (status === 'healthy') return 'success';
  if (status === 'degraded') return 'moved';
  return 'removed';
}

const ProjectPageApp = () => {
  const [summary, setSummary] = useState<ProjectReadinessSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [serviceName, setServiceName] = useState('');
  const [environment, setEnvironment] = useState('production');
  const [signalStatus, setSignalStatus] = useState<SignalStatus>('degraded');
  const [signalSummary, setSignalSummary] = useState('');
  const [issueKey, setIssueKey] = useState('');

  const loadSummary = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = (await invoke('getProjectReadiness')) as ProjectReadinessSummary;
      setSummary(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Release Hub.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  const handleSeedDemo = async () => {
    setBusy(true);
    setNotice(null);
    setError(null);
    try {
      const res = (await invoke('seedDemoContext')) as { count: number; sampleIssueKey: string | null };
      setNotice(
        `Seeded ${res.count} release signals${res.sampleIssueKey ? ` (linked to ${res.sampleIssueKey})` : ''} and synced with Teamwork Graph.`
      );
      await loadSummary();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to seed demo signals.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddSignal = async () => {
    if (!serviceName.trim() || !signalSummary.trim()) {
      setError('Enter both a service name and signal summary.');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await invoke('addExternalSignal', {
        serviceName: serviceName.trim(),
        environment: environment.trim() || 'production',
        status: signalStatus,
        summary: signalSummary.trim(),
        issueKey: issueKey.trim() || undefined,
      });
      setServiceName('');
      setSignalSummary('');
      setIssueKey('');
      setNotice('Signal saved and pushed to Teamwork Graph.');
      await loadSummary();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add signal.');
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <Inline space="space.100" alignBlock="center">
        <Spinner size="large" />
        <Text>Loading ShipGuard Release Readiness Hub...</Text>
      </Inline>
    );
  }

  if (error && !summary) {
    return (
      <SectionMessage appearance="error" title="Could not load ShipGuard Release Hub">
        <Text>{error}</Text>
      </SectionMessage>
    );
  }

  if (!summary) return null;

  const head = {
    cells: [
      { key: 'key', content: 'Issue' },
      { key: 'summary', content: 'Summary' },
      { key: 'score', content: 'Confidence' },
      { key: 'verdict', content: 'Verdict' },
      { key: 'topRisk', content: 'Primary Risk Factor' },
      { key: 'owner', content: 'Owner' },
    ],
  };

  const rows = summary.issues.map((item) => ({
    key: item.issueKey,
    cells: [
      { key: 'key', content: <Strong>{item.issueKey}</Strong> },
      { key: 'summary', content: item.summary },
      { key: 'score', content: `${item.score}/100` },
      {
        key: 'verdict',
        content: (
          <Lozenge appearance={verdictAppearance(item.verdict)} isBold>
            {item.verdict}
          </Lozenge>
        ),
      },
      {
        key: 'topRisk',
        content: item.riskFactors[0]?.title ?? 'All checks clear',
      },
      { key: 'owner', content: item.assigneeName ?? 'Unassigned' },
    ],
  }));

  return (
    <Stack space="space.300">
      <Inline spread="space-between" alignBlock="center">
        <Stack space="space.050">
          <Heading as="h1">ShipGuard Release Hub — {summary.projectKey}</Heading>
          <Text>
            Live release confidence across Jira issues, recorded decisions, and Teamwork Graph deployment signals.
          </Text>
        </Stack>
        <ButtonGroup label="Hub actions">
          <Button appearance="default" isDisabled={busy} onClick={() => void handleSeedDemo()}>
            Load Demo Signals
          </Button>
          <Button appearance="primary" isDisabled={busy} onClick={() => void loadSummary()}>
            Refresh Hub
          </Button>
        </ButtonGroup>
      </Inline>

      {notice && (
        <SectionMessage appearance="success">
          <Text>{notice}</Text>
        </SectionMessage>
      )}
      {error && (
        <SectionMessage appearance="error">
          <Text>{error}</Text>
        </SectionMessage>
      )}

      <Inline space="space.200">
        <Box padding="space.150">
          <Stack space="space.050">
            <Text>Average Confidence</Text>
            <Heading as="h2">{summary.averageScore}/100</Heading>
          </Stack>
        </Box>
        <Box padding="space.150">
          <Stack space="space.050">
            <Text>Ready to Ship (GO)</Text>
            <Heading as="h2">{summary.goCount}</Heading>
          </Stack>
        </Box>
        <Box padding="space.150">
          <Stack space="space.050">
            <Text>Needs Attention (CAUTION)</Text>
            <Heading as="h2">{summary.cautionCount}</Heading>
          </Stack>
        </Box>
        <Box padding="space.150">
          <Stack space="space.050">
            <Text>Blocked (HOLD)</Text>
            <Heading as="h2">{summary.holdCount}</Heading>
          </Stack>
        </Box>
      </Inline>

      <Stack space="space.100">
        <Heading as="h3">Open Issues Ranked by Release Risk</Heading>
        <DynamicTable
          head={head}
          rows={rows}
          rowsPerPage={10}
          emptyView={<Text>No open issues found in {summary.projectKey}.</Text>}
        />
      </Stack>

      <Stack space="space.150">
        <Heading as="h3">Teamwork Graph Deployment & Incident Signals</Heading>
        {summary.signals.length === 0 ? (
          <Text>No external signals synced yet. Click "Load Demo Signals" or add one below.</Text>
        ) : (
          summary.signals.map((sig) => (
            <Inline key={sig.id} space="space.100" alignBlock="center">
              <Lozenge appearance={signalAppearance(sig.status)} isBold>
                {sig.status.toUpperCase()}
              </Lozenge>
              <Text>
                <Strong>{sig.serviceName}</Strong> ({sig.environment}) — {sig.summary}
                {sig.issueKey ? ` [${sig.issueKey}]` : ''}
              </Text>
            </Inline>
          ))
        )}

        <Heading as="h4">Publish Signal to ShipGuard & Teamwork Graph</Heading>
        <Inline space="space.100">
          <Textfield
            name="serviceName"
            placeholder="Service (e.g. checkout-api)"
            value={serviceName}
            onChange={(e) => setServiceName(e.target.value)}
          />
          <Textfield
            name="environment"
            placeholder="Environment (production/staging)"
            value={environment}
            onChange={(e) => setEnvironment(e.target.value)}
          />
          <Textfield
            name="issueKey"
            placeholder="Jira Issue Key (optional)"
            value={issueKey}
            onChange={(e) => setIssueKey(e.target.value)}
          />
        </Inline>
        <ButtonGroup label="Signal health status">
          {(['healthy', 'degraded', 'incident'] as SignalStatus[]).map((st) => (
            <Button
              key={st}
              appearance={signalStatus === st ? 'primary' : 'default'}
              onClick={() => setSignalStatus(st)}
            >
              {st.toUpperCase()}
            </Button>
          ))}
        </ButtonGroup>
        <Textfield
          name="signalSummary"
          placeholder="Summary (e.g. Canary error rate 4.2% on v2.15)"
          value={signalSummary}
          onChange={(e) => setSignalSummary(e.target.value)}
        />
        <Button appearance="primary" isDisabled={busy} onClick={() => void handleAddSignal()}>
          Sync Signal to Teamwork Graph
        </Button>
      </Stack>
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <ProjectPageApp />
  </React.StrictMode>
);
