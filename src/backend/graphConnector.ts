import { graph, types } from '@forge/teamwork-graph';
import { ExternalSignal } from './types';
import { getConnectorState, setConnectorState } from './storage';

export interface ConnectionRequest {
  name: string;
  configProperties: Record<string, unknown>;
}

export interface OnConnectionChangeRequest extends ConnectionRequest {
  action: 'CREATED' | 'UPDATED' | 'DELETED';
  connectionId: string;
}

export interface ConnectionResponse {
  success: boolean;
  message?: string;
}

export const validateConnection = async (
  request: ConnectionRequest
): Promise<types.ValidateConnectionResponse> => {
  const sourceName = String(request.configProperties?.sourceName ?? '').trim();
  const apiEndpoint = String(request.configProperties?.apiEndpoint ?? 'demo').trim();

  if (!sourceName) {
    return {
      success: false,
      reasonCode: types.CONNECTION_VALIDATION_REASON_CODES.INVALID_CONFIGURATION,
      message: 'A Source Name is required to configure ShipGuard Release Signals.',
    };
  }

  if (apiEndpoint && apiEndpoint.toLowerCase() !== 'demo') {
    try {
      const parsed = new URL(apiEndpoint);
      if (parsed.protocol !== 'https:') {
        return {
          success: false,
          reasonCode: types.CONNECTION_VALIDATION_REASON_CODES.INVALID_CONFIGURATION,
          message: 'Signal Feed URL must use HTTPS or be set to "demo".',
        };
      }
    } catch {
      return {
        success: false,
        reasonCode: types.CONNECTION_VALIDATION_REASON_CODES.INVALID_CONFIGURATION,
        message: 'Signal Feed URL is not a valid URL (use https://... or "demo").',
      };
    }
  }

  return {
    success: true,
    message: `Validated ShipGuard Release Signals source "${sourceName}".`,
  };
};

export const onConnectionChange = async (
  request: OnConnectionChangeRequest
): Promise<ConnectionResponse> => {
  const sourceName = String(request.configProperties?.sourceName ?? request.name ?? 'ShipGuard Signals');
  const apiEndpoint = String(request.configProperties?.apiEndpoint ?? 'demo');

  if (request.action === 'DELETED') {
    await setConnectorState(null);
    return { success: true, message: 'Connector state cleared.' };
  }

  await setConnectorState({
    connectionId: request.connectionId,
    sourceName,
    apiEndpoint,
    updatedAt: new Date().toISOString(),
  });

  return {
    success: true,
    message: `ShipGuard connector ${request.action.toLowerCase()} for ${sourceName}.`,
  };
};

export function buildTeamworkGraphDocument(signal: ExternalSignal): types.DocumentObject {
  const statusTag = signal.status.toUpperCase();
  const nowIso = signal.updatedAt || new Date().toISOString();
  const safeId = `shipguard-signal-${signal.serviceName}-${signal.environment}`
    .toLowerCase()
    .replace(/[^a-z0-9-_]/g, '-');

  return {
    schemaVersion: '2.0',
    id: safeId,
    updateSequenceNumber: Date.now(),
    displayName: `[${statusTag}] ${signal.serviceName} (${signal.environment}) — Release Signal`,
    description: signal.summary,
    url: `https://shipguard-context.atlassian.net/signals/${safeId}`,
    createdAt: nowIso,
    lastUpdatedAt: nowIso,
    permissions: [
      {
        accessControls: [
          {
            principals: [{ type: 'EVERYONE' }],
          },
        ],
      },
    ],
    'atlassian:document': {
      type: {
        category: 'DOCUMENT',
        mimeType: 'text/plain',
      },
      content: {
        mimeType: 'text/plain',
        text: [
          `Service: ${signal.serviceName}`,
          `Environment: ${signal.environment}`,
          `Status: ${statusTag}`,
          signal.issueKey ? `Related Jira Issue: ${signal.issueKey}` : '',
          signal.projectKey ? `Project: ${signal.projectKey}` : '',
          `Summary: ${signal.summary}`,
        ]
          .filter(Boolean)
          .join('\n'),
      },
      labels: ['shipguard', signal.environment, signal.status, signal.serviceName],
    },
  };
}

export async function ingestSignalToTeamworkGraph(signal: ExternalSignal): Promise<boolean> {
  const connector = await getConnectorState();
  if (!connector?.connectionId) {
    return false;
  }

  try {
    const doc = buildTeamworkGraphDocument(signal);
    const response = await graph.setObjects({
      connectionId: connector.connectionId,
      objects: [doc],
    });
    return Boolean(response?.success);
  } catch (err) {
    console.warn('Teamwork Graph ingestion skipped or failed:', err);
    return false;
  }
}
