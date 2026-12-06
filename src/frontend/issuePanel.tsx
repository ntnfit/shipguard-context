import React, { useCallback, useEffect, useState } from 'react';
import ForgeReconciler, {
  Badge,
  Box,
  Button,
  ButtonGroup,
  Heading,
  Inline,
  Lozenge,
  ProgressBar,
  SectionMessage,
  Spinner,
  Stack,
  Strong,
  Text,
  Textfield,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import type { ShipReadinessReport, Verdict } from '../backend/types';

function verdictAppearance(verdict: Verdict): 'success' | 'moved' | 'removed' {
  if (verdict === 'GO') return 'success';
  if (verdict === 'CAUTION') return 'moved';
  return 'removed';
}

function severityAppearance(severity: string): 'removed' | 'moved' | 'inprogress' | 'success' | 'default' {
  if (severity === 'critical') return 'removed';
  if (severity === 'high' || severity === 'medium') return 'moved';
  if (severity === 'positive') return 'success';
  return 'default';
}

const IssuePanelApp = () => {
  const [report, setReport] = useState<ShipReadinessReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rationale, setRationale] = useState('');
  const [selectedVerdict, setSelectedVerdict] = useState<Verdict>('GO');
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadReport = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = (await invoke('getIssueReadiness')) as ShipReadinessReport;
      setReport(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to evaluate ship readiness.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  const handleRecordDecision = async () => {
    if (!report) return;
    setSubmitting(true);
    setFeedback(null);
    setError(null);
    try {
      const updated = (await invoke('recordIssueDecision', {
        issueKey: report.issueKey,
        verdict: selectedVerdict,
        rationale: rationale.trim() || `Marked ${selectedVerdict} via ShipGuard Context.`,
      })) as ShipReadinessReport;
      setReport(updated);
      setRationale('');
      setFeedback(`Recorded ${selectedVerdict} decision and posted audit comment to ${report.issueKey}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record release decision.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <Inline space="space.100" alignBlock="center">
        <Spinner size="medium" />
        <Text>Analyzing Jira context, blockers, and Teamwork Graph signals...</Text>
      </Inline>
    );
  }

  if (error && !report) {
    return (
      <SectionMessage appearance="error" title="ShipGuard Context unavailable">
        <Text>{error}</Text>
      </SectionMessage>
    );
  }

  if (!report) return null;

  return (
    <Stack space="space.200">
      <Inline spread="space-between" alignBlock="center">
        <Inline space="space.100" alignBlock="center">
          <Heading as="h3">Ship Confidence: {report.score}/100</Heading>
          <Lozenge appearance={verdictAppearance(report.verdict)} isBold>
            {report.verdict}
          </Lozenge>
        </Inline>
        <Button appearance="subtle" onClick={() => void loadReport()}>
          Refresh
        </Button>
      </Inline>

      <ProgressBar
        ariaLabel="Ship Confidence Score"
        value={report.score / 100}
        appearance={report.verdict === 'GO' ? 'success' : 'default'}
      />

      {feedback && (
        <SectionMessage appearance="success">
          <Text>{feedback}</Text>
        </SectionMessage>
      )}
      {error && (
        <SectionMessage appearance="error">
          <Text>{error}</Text>
        </SectionMessage>
      )}

      <Stack space="space.100">
        <Heading as="h4">Pre-Flight Checklist</Heading>
        {report.checklist.map((item) => (
          <Inline key={item.id} space="space.100" alignBlock="center">
            <Lozenge appearance={item.passed ? 'success' : 'removed'}>
              {item.passed ? 'PASS' : 'RISK'}
            </Lozenge>
            <Text>
              <Strong>{item.label}</Strong> — {item.detail}
            </Text>
          </Inline>
        ))}
      </Stack>

      {report.riskFactors.length > 0 && (
        <Stack space="space.100">
          <Heading as="h4">Context Findings & Remediation</Heading>
          {report.riskFactors.map((rf) => (
            <Box key={rf.id} padding="space.100">
              <Stack space="space.050">
                <Inline space="space.100" alignBlock="center">
                  <Lozenge appearance={severityAppearance(rf.severity)}>
                    {rf.severity.toUpperCase()}
                  </Lozenge>
                  <Badge appearance={rf.impact < 0 ? 'removed' : 'added'}>
                    {rf.impact > 0 ? `+${rf.impact}` : `${rf.impact}`}
                  </Badge>
                  <Text>
                    <Strong>{rf.title}</Strong>
                  </Text>
                </Inline>
                <Text>{rf.detail}</Text>
                <Text>Next step: {rf.remediation}</Text>
              </Stack>
            </Box>
          ))}
        </Stack>
      )}

      <Stack space="space.100">
        <Heading as="h4">Record Release Decision</Heading>
        <ButtonGroup label="Select decision verdict">
          {(['GO', 'CAUTION', 'HOLD'] as Verdict[]).map((v) => (
            <Button
              key={v}
              appearance={selectedVerdict === v ? 'primary' : 'default'}
              onClick={() => setSelectedVerdict(v)}
            >
              {v}
            </Button>
          ))}
        </ButtonGroup>
        <Textfield
          name="rationale"
          placeholder="Decision rationale (e.g., Load test passed on staging, rollback verified)"
          value={rationale}
          onChange={(e) => setRationale(e.target.value)}
        />
        <Button appearance="primary" isDisabled={submitting} onClick={() => void handleRecordDecision()}>
          {submitting ? 'Saving...' : `Record ${selectedVerdict} Decision`}
        </Button>
      </Stack>

      {report.recentDecisions.length > 0 && (
        <Stack space="space.050">
          <Heading as="h4">Recent Decisions</Heading>
          {report.recentDecisions.map((dec) => (
            <Inline key={dec.id} space="space.100" alignBlock="center">
              <Lozenge appearance={verdictAppearance(dec.verdict)}>{dec.verdict}</Lozenge>
              <Text>
                {dec.rationale} — <Strong>{dec.author}</Strong>
              </Text>
            </Inline>
          ))}
        </Stack>
      )}
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <IssuePanelApp />
  </React.StrictMode>
);
