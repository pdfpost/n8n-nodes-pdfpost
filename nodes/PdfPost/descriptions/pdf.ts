import type { INodeProperties } from 'n8n-workflow';
import { pdfTemplateLocator, waitForCompletionFields } from './shared';

export const pdfOperations: INodeProperties[] = [
  {
    displayName: 'Operation',
    name: 'operation',
    type: 'options',
    noDataExpression: true,
    displayOptions: {
      show: {
        resource: ['pdf'],
      },
    },
    options: [
      {
        name: 'Render',
        value: 'render',
        description: 'Synchronously render a single PDF (stream binary or R2 artifact URL)',
        action: 'Render a single PDF',
      },
      {
        name: 'Render Batch',
        value: 'renderBatch',
        description: 'Asynchronously render a batch of PDFs into a ZIP archive',
        action: 'Render a batch of PDFs',
      },
      {
        name: 'Validate Data',
        value: 'validate',
        description: 'Dry-run validate render data against a template schema with zero quota cost',
        action: 'Validate render data',
      },
      {
        name: 'Upload Temp Image',
        value: 'uploadTempImage',
        description: 'Upload a temporary WebP/SVG image for dynamic rendering and return batchToken + tmp key',
        action: 'Upload a temporary render image',
      },
    ],
    default: 'render',
  },
];

export const pdfFields: INodeProperties[] = [
  // Shared template locator for render, renderBatch, validate
  pdfTemplateLocator(
    'templateId',
    'PDF Template',
    'searchEnabledPdfTemplates',
    {
      show: {
        resource: ['pdf'],
        operation: ['render', 'renderBatch', 'validate'],
      },
    },
    'Enabled PDF template with a published active version.',
  ),

  // Render data (single object)
  {
    displayName: 'Data (JSON)',
    name: 'data',
    type: 'json',
    default: '{}',
    required: true,
    description: 'Single JSON object matching the PDF template inputSchema.',
    displayOptions: {
      show: {
        resource: ['pdf'],
        operation: ['render'],
      },
    },
  },
  // Render output mode
  {
    displayName: 'Output Mode',
    name: 'output',
    type: 'options',
    options: [
      {
        name: 'Stream (Binary PDF)',
        value: 'stream',
        description: 'Return the PDF directly as n8n binary data alongside metadata',
      },
      {
        name: 'Artifact (Presigned R2 URL)',
        value: 'artifact',
        description: 'Store the PDF for 24h in PDFPost R2 and return a 15-minute downloadUrl',
      },
    ],
    default: 'stream',
    displayOptions: {
      show: {
        resource: ['pdf'],
        operation: ['render'],
      },
    },
  },
  {
    displayName: 'Output Binary Property',
    name: 'outputBinaryPropertyName',
    type: 'string',
    default: 'data',
    description: 'Binary property name that receives the rendered PDF file.',
    displayOptions: {
      show: {
        resource: ['pdf'],
        operation: ['render'],
        output: ['stream'],
      },
    },
  },

  // Render Batch data (array)
  {
    displayName: 'Batch Data (JSON Array)',
    name: 'batchData',
    type: 'json',
    default: '[]',
    required: true,
    description: 'Non-empty JSON array of objects. Each object becomes one PDF in the output ZIP.',
    displayOptions: {
      show: {
        resource: ['pdf'],
        operation: ['renderBatch'],
      },
    },
  },

  // Validate data (object or array)
  {
    displayName: 'Data (JSON Object or Array)',
    name: 'validateData',
    type: 'json',
    default: '{}',
    required: true,
    description: 'Single JSON object or array of objects to dry-run validate.',
    displayOptions: {
      show: {
        resource: ['pdf'],
        operation: ['validate'],
      },
    },
  },
  {
    displayName: 'Strict Mode',
    name: 'strict',
    type: 'boolean',
    default: false,
    description: 'Whether to reject unknown fields not declared in the template schema.',
    displayOptions: {
      show: {
        resource: ['pdf'],
        operation: ['validate'],
      },
    },
  },

  // Additional options for render / renderBatch / validate
  {
    displayName: 'Additional Options',
    name: 'additionalOptions',
    type: 'collection',
    placeholder: 'Add Option',
    default: {},
    displayOptions: {
      show: {
        resource: ['pdf'],
        operation: ['render', 'renderBatch', 'validate'],
      },
    },
    options: [
      {
        displayName: 'Version ID',
        name: 'versionId',
        type: 'string',
        default: '',
        description: 'Optional published version ID. Leave blank to use the active version.',
      },
      {
        displayName: 'Batch Token',
        name: 'batchToken',
        type: 'string',
        typeOptions: { password: true },
        default: '',
        description: 'batchToken returned by Upload Temp Image when data references tmp:... keys.',
      },
      {
        displayName: 'Filename',
        name: 'filename',
        type: 'string',
        default: '',
        description: 'Optional output PDF or ZIP filename (applies to Render and Render Batch).',
      },
      {
        displayName: 'Filename Rule (Liquid)',
        name: 'filenameRule',
        type: 'string',
        default: '',
        placeholder: 'CI-{{ invoiceNo | strip | upcase }}.pdf',
        description: 'Optional per-PDF filename rule using controlled Liquid syntax (Render Batch only).',
      },
      {
        displayName: 'Idempotency Key',
        name: 'idempotencyKey',
        type: 'string',
        default: '',
        description: 'Optional key (max 128 chars, 24h replay) to prevent duplicate billing on retries.',
      },
    ],
  },

  // Wait for completion fields for renderBatch
  ...waitForCompletionFields('pdf', ['renderBatch'], true),

  // Upload Temp Image fields
  {
    displayName: 'Input Binary Property',
    name: 'binaryPropertyName',
    type: 'string',
    default: 'data',
    required: true,
    description: 'Name of the incoming binary property containing a static WebP or SVG image (<= 5 MiB).',
    displayOptions: {
      show: {
        resource: ['pdf'],
        operation: ['uploadTempImage'],
      },
    },
  },
  {
    displayName: 'Upload Options',
    name: 'uploadOptions',
    type: 'collection',
    placeholder: 'Add Option',
    default: {},
    displayOptions: {
      show: {
        resource: ['pdf'],
        operation: ['uploadTempImage'],
      },
    },
    options: [
      {
        displayName: 'Content Type Override',
        name: 'contentType',
        type: 'options',
        options: [
          { name: 'Auto-Detect from Binary', value: '' },
          { name: 'image/webp (Static WebP)', value: 'image/webp' },
          { name: 'image/svg+xml (SVG)', value: 'image/svg+xml' },
        ],
        default: '',
        description: 'MIME type override when the incoming binary lacks an accurate MIME type.',
      },
      {
        displayName: 'Client Reference',
        name: 'clientRef',
        type: 'string',
        default: '',
        placeholder: 'logo.webp',
        description: 'Optional caller reference (max 120 chars). Defaults to the binary filename.',
      },
      {
        displayName: 'Existing Batch Token',
        name: 'existingBatchToken',
        type: 'string',
        typeOptions: { password: true },
        default: '',
        description: 'Optional existing batchToken to append another temporary image to the same batch.',
      },
    ],
  },
];
