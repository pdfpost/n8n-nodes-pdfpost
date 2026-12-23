import type { INodeProperties } from 'n8n-workflow';

export const pdfTemplateLocator = (
  name: string,
  displayName: string,
  searchListMethod: 'searchEnabledPdfTemplates' | 'searchAllPdfTemplates',
  displayOptions: INodeProperties['displayOptions'],
  description = 'PDF template ID (for example K7mN2pQ9xR4).',
): INodeProperties => ({
  displayName,
  name,
  type: 'resourceLocator',
  default: { mode: 'list', value: '' },
  required: true,
  description,
  displayOptions,
  modes: [
    {
      displayName: 'From List',
      name: 'list',
      type: 'list',
      typeOptions: {
        searchListMethod,
        searchable: true,
      },
    },
    {
      displayName: 'By ID',
      name: 'id',
      type: 'string',
      placeholder: 'K7mN2pQ9xR4',
    },
  ],
});

export const emailTemplateLocator = (
  name: string,
  displayName: string,
  searchListMethod: 'searchEnabledEmailTemplates' | 'searchAllEmailTemplates',
  displayOptions: INodeProperties['displayOptions'],
  description = 'Email template ID (for example E6fG1hI4jK9).',
): INodeProperties => ({
  displayName,
  name,
  type: 'resourceLocator',
  default: { mode: 'list', value: '' },
  required: true,
  description,
  displayOptions,
  modes: [
    {
      displayName: 'From List',
      name: 'list',
      type: 'list',
      typeOptions: {
        searchListMethod,
        searchable: true,
      },
    },
    {
      displayName: 'By ID',
      name: 'id',
      type: 'string',
      placeholder: 'E6fG1hI4jK9',
    },
  ],
});

export const waitForCompletionFields = (
  resource: string,
  operations: string[],
  includeDownloadZip = false,
): INodeProperties[] => [
  {
    displayName: 'Wait for Completion',
    name: 'waitForCompletion',
    type: 'boolean',
    default: false,
    description:
      'Whether to poll GET /jobs/{jobId} until the asynchronous job reaches a terminal status (succeeded, partial_failed, or failed).',
    displayOptions: {
      show: {
        resource: [resource],
        operation: operations,
      },
    },
  },
  {
    displayName: 'Poll Interval (Seconds)',
    name: 'pollIntervalSeconds',
    type: 'number',
    typeOptions: { minValue: 1, maxValue: 30 },
    default: 2,
    description: 'Initial polling interval in seconds (uses 1.25x backoff up to 10s).',
    displayOptions: {
      show: {
        resource: [resource],
        operation: operations,
        waitForCompletion: [true],
      },
    },
  },
  {
    displayName: 'Poll Timeout (Seconds)',
    name: 'pollTimeoutSeconds',
    type: 'number',
    typeOptions: { minValue: 5, maxValue: 600 },
    default: 120,
    description: 'Maximum time to wait for job completion before throwing a timeout error that includes the jobId.',
    displayOptions: {
      show: {
        resource: [resource],
        operation: operations,
        waitForCompletion: [true],
      },
    },
  },
  ...(includeDownloadZip
    ? ([
        {
          displayName: 'Download ZIP Binary',
          name: 'downloadZip',
          type: 'boolean',
          default: false,
          description:
            'Whether to download the completed batch ZIP artifact and attach it as n8n binary data.',
          displayOptions: {
            show: {
              resource: [resource],
              operation: operations,
              waitForCompletion: [true],
            },
          },
        },
        {
          displayName: 'Output Binary Property',
          name: 'outputBinaryPropertyName',
          type: 'string',
          default: 'data',
          description: 'Name of the binary property that receives the downloaded ZIP file.',
          displayOptions: {
            show: {
              resource: [resource],
              operation: operations,
              waitForCompletion: [true],
              downloadZip: [true],
            },
          },
        },
      ] satisfies INodeProperties[])
    : []),
];
