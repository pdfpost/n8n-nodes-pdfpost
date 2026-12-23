import type { INodeProperties } from 'n8n-workflow';

export const jobOperations: INodeProperties[] = [
  {
    displayName: 'Operation',
    name: 'operation',
    type: 'options',
    noDataExpression: true,
    displayOptions: {
      show: {
        resource: ['job'],
      },
    },
    options: [
      {
        name: 'Get',
        value: 'get',
        description: 'Get the status, errors, billing, delivery summary, or ZIP link of an async job',
        action: 'Get an async job',
      },
    ],
    default: 'get',
  },
];

export const jobFields: INodeProperties[] = [
  {
    displayName: 'Job ID',
    name: 'jobId',
    type: 'string',
    default: '',
    required: true,
    placeholder: 'J9kL4mN7pQ2',
    description: 'Job ID returned by Render Batch, Deliver, or Deliver Batch.',
    displayOptions: {
      show: {
        resource: ['job'],
        operation: ['get'],
      },
    },
  },
  {
    displayName: 'Download Artifact Binary',
    name: 'downloadArtifact',
    type: 'boolean',
    default: false,
    description:
      'Whether to download the ZIP artifact when downloadUrl is available and not expired, attaching it as n8n binary data.',
    displayOptions: {
      show: {
        resource: ['job'],
        operation: ['get'],
      },
    },
  },
  {
    displayName: 'Output Binary Property',
    name: 'outputBinaryPropertyName',
    type: 'string',
    default: 'data',
    description: 'Binary property name that receives the downloaded ZIP archive.',
    displayOptions: {
      show: {
        resource: ['job'],
        operation: ['get'],
        downloadArtifact: [true],
      },
    },
  },
];
