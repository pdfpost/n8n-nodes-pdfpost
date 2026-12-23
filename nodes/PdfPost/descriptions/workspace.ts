import type { INodeProperties } from 'n8n-workflow';

export const workspaceOperations: INodeProperties[] = [
  {
    displayName: 'Operation',
    name: 'operation',
    type: 'options',
    noDataExpression: true,
    displayOptions: {
      show: {
        resource: ['workspace'],
      },
    },
    options: [
      {
        name: 'Get Workspace',
        value: 'get',
        description: 'Inspect workspace plan, quota, entitlements, and API key scopes',
        action: 'Get workspace info and quota',
      },
      {
        name: 'Get Overview',
        value: 'getOverview',
        description: 'Read usage KPIs, trends, source breakdown, alerts, and template counts',
        action: 'Get workspace usage overview',
      },
    ],
    default: 'get',
  },
];

export const workspaceFields: INodeProperties[] = [
  {
    displayName: 'Range',
    name: 'range',
    type: 'options',
    options: [
      { name: 'Last 24 Hours', value: '24h' },
      { name: 'Last 3 Days', value: '3d' },
      { name: 'Last 7 Days (Default)', value: '7d' },
      { name: 'Last 30 Days', value: '30d' },
    ],
    default: '7d',
    displayOptions: {
      show: {
        resource: ['workspace'],
        operation: ['getOverview'],
      },
    },
  },
  {
    displayName: 'Timezone',
    name: 'tz',
    type: 'string',
    default: 'UTC',
    placeholder: 'Asia/Shanghai',
    description: 'IANA timezone name used for trend buckets (defaults to UTC).',
    displayOptions: {
      show: {
        resource: ['workspace'],
        operation: ['getOverview'],
      },
    },
  },
];
