import type { INodeProperties } from 'n8n-workflow';
import { emailTemplateLocator, waitForCompletionFields } from './shared';

export const emailOperations: INodeProperties[] = [
  {
    displayName: 'Operation',
    name: 'operation',
    type: 'options',
    noDataExpression: true,
    displayOptions: {
      show: {
        resource: ['email'],
      },
    },
    options: [
      {
        name: 'Deliver',
        value: 'deliver',
        description: 'Queue a single email delivery with dynamic PDF attachments (Pro+)',
        action: 'Deliver a single email',
      },
      {
        name: 'Deliver Batch',
        value: 'deliverBatch',
        description: 'Queue a batch of email deliveries for one template (Pro+)',
        action: 'Deliver a batch of emails',
      },
    ],
    default: 'deliver',
  },
];

export const emailFields: INodeProperties[] = [
  emailTemplateLocator(
    'emailTemplateId',
    'Email Template',
    'searchEnabledEmailTemplates',
    {
      show: {
        resource: ['email'],
        operation: ['deliver', 'deliverBatch'],
      },
    },
    'Enabled email template with a published active version (Pro+ plan).',
  ),

  // Single deliver fields
  {
    displayName: 'To',
    name: 'to',
    type: 'string',
    default: '',
    required: true,
    placeholder: 'customer@example.com',
    description: 'Single recipient email address.',
    displayOptions: {
      show: {
        resource: ['email'],
        operation: ['deliver'],
      },
    },
  },
  {
    displayName: 'Email Data (JSON)',
    name: 'data',
    type: 'json',
    default: '{}',
    description: 'Email-only template variables JSON object (used for subject, body, and attachment filenameRule).',
    displayOptions: {
      show: {
        resource: ['email'],
        operation: ['deliver'],
      },
    },
  },
  {
    displayName: 'Attachments Data (JSON Array)',
    name: 'attachments',
    type: 'json',
    default: '[]',
    description:
      'Per-slot PDF attachment data in exact template slot order: [{ "pdfTemplateId": "...", "data": { ... } }]. Pass "data": {} to skip rendering and billing a slot. Leave [] when the email template has no attachments.',
    displayOptions: {
      show: {
        resource: ['email'],
        operation: ['deliver'],
      },
    },
  },

  // Batch deliver fields
  {
    displayName: 'Recipients (JSON Array)',
    name: 'recipients',
    type: 'json',
    default: '[]',
    required: true,
    description:
      'Non-empty JSON array of recipient objects: [{ "to": "...", "cc": [], "replyTo": "...", "data": { ... }, "attachments": [{ "pdfTemplateId": "...", "data": { ... } }] }]. Use "data": {} on a slot to skip that PDF.',
    displayOptions: {
      show: {
        resource: ['email'],
        operation: ['deliverBatch'],
      },
    },
  },

  // Additional options
  {
    displayName: 'Additional Options',
    name: 'emailOptions',
    type: 'collection',
    placeholder: 'Add Option',
    default: {},
    displayOptions: {
      show: {
        resource: ['email'],
        operation: ['deliver', 'deliverBatch'],
      },
    },
    options: [
      {
        displayName: 'Version ID',
        name: 'versionId',
        type: 'string',
        default: '',
        description: 'Optional published email template version ID. Leave blank to use active version.',
      },
      {
        displayName: 'CC (Comma-Separated)',
        name: 'cc',
        type: 'string',
        default: '',
        placeholder: 'ops@example.com, finance@example.com',
        description: 'Optional CC email addresses (single deliver only, max 50; each unique CC counts as 1 email quota credit).',
      },
      {
        displayName: 'Reply-To',
        name: 'replyTo',
        type: 'string',
        default: '',
        placeholder: 'support@example.com',
        description: 'Optional Reply-To email address (single deliver only).',
      },
      {
        displayName: 'Mail Channel ID',
        name: 'channelId',
        type: 'string',
        default: '',
        description: 'Optional explicit mail channel ID (mutually exclusive with Routing Rule ID).',
      },
      {
        displayName: 'Routing Rule ID',
        name: 'routingRuleId',
        type: 'string',
        default: '',
        description: 'Optional explicit routing rule ID (mutually exclusive with Mail Channel ID).',
      },
      {
        displayName: 'Idempotency Key',
        name: 'idempotencyKey',
        type: 'string',
        default: '',
        description: 'Optional key (max 128 chars, 24h replay) to prevent duplicate delivery on retries.',
      },
    ],
  },

  ...waitForCompletionFields('email', ['deliver', 'deliverBatch'], false),
];
