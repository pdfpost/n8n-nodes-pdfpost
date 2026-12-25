import type { INodeProperties } from 'n8n-workflow';
import { emailTemplateLocator, pdfTemplateLocator } from './shared';

export const templateOperations: INodeProperties[] = [
  {
    displayName: 'Operation',
    name: 'operation',
    type: 'options',
    noDataExpression: true,
    displayOptions: {
      show: {
        resource: ['template'],
      },
    },
    options: [
      {
        name: 'List PDF Templates',
        value: 'listPdf',
        description: 'List PDF templates with variable hints and 30-day usage',
        action: 'List PDF templates',
      },
      {
        name: 'Get PDF Template',
        value: 'getPdf',
        description: 'Get PDF template metadata, closed inputSchema, and 30-day metrics',
        action: 'Get a PDF template',
      },
      {
        name: 'Get PDF Template Logs',
        value: 'getPdfLogs',
        description: 'Read recent audit logs for a PDF template (up to 100 entries)',
        action: 'Get PDF template logs',
      },
      {
        name: 'List Email Templates',
        value: 'listEmail',
        description: 'List email templates with email variable hints, attachment summaries, and 30-day usage (Pro+)',
        action: 'List email templates',
      },
      {
        name: 'Get Email Template',
        value: 'getEmail',
        description: 'Get email template metadata, routing summary, email inputSchema, and per-slot PDF attachment schemas (Pro+)',
        action: 'Get an email template',
      },
      {
        name: 'Get Email Template Logs',
        value: 'getEmailLogs',
        description: 'Read recent masked audit logs for an email template (Pro+, up to 100 entries)',
        action: 'Get email template logs',
      },
    ],
    default: 'listPdf',
  },
];

export const templateFields: INodeProperties[] = [
  // PDF template locators
  pdfTemplateLocator(
    'templateId',
    'PDF Template',
    'searchAllPdfTemplates',
    {
      show: {
        resource: ['template'],
        operation: ['getPdf', 'getPdfLogs'],
      },
    },
  ),
  // Email template locators
  emailTemplateLocator(
    'emailTemplateId',
    'Email Template',
    'searchAllEmailTemplates',
    {
      show: {
        resource: ['template'],
        operation: ['getEmail', 'getEmailLogs'],
      },
    },
  ),
  // Optional versionId for getEmail
  {
    displayName: 'Version ID',
    name: 'versionId',
    type: 'string',
    default: '',
    description: 'Optional version ID to inspect (defaults to active version, then draft).',
    displayOptions: {
      show: {
        resource: ['template'],
        operation: ['getEmail'],
      },
    },
  },
  // List filters
  {
    displayName: 'Filters',
    name: 'filters',
    type: 'collection',
    placeholder: 'Add Filter',
    default: {},
    displayOptions: {
      show: {
        resource: ['template'],
        operation: ['listPdf', 'listEmail'],
      },
    },
    options: [
      {
        displayName: 'Search Query',
        name: 'q',
        type: 'string',
        default: '',
        description: 'Case-insensitive keyword matched against template name and description.',
      },
      {
        displayName: 'Category',
        name: 'category',
        type: 'options',
        options: [
          { name: 'All', value: '' },
          { name: 'Trade', value: 'trade' },
          { name: 'Logistics', value: 'logistics' },
          { name: 'Finance', value: 'finance' },
          { name: 'General', value: 'general' },
          { name: 'Other', value: 'other' },
        ],
        default: '',
        description: 'PDF template category filter (ignored for email templates).',
      },
      {
        displayName: 'Status',
        name: 'status',
        type: 'options',
        options: [
          { name: 'Enabled (Default)', value: 'enabled' },
          { name: 'All', value: 'all' },
          { name: 'Disabled', value: 'disabled' },
          { name: 'Unlaunched', value: 'unlaunched' },
          { name: 'Has Draft', value: 'has_draft' },
        ],
        default: 'enabled',
      },
      {
        displayName: 'Cursor',
        name: 'cursor',
        type: 'string',
        default: '',
        description: 'Opaque pagination cursor from a previous nextCursor response.',
      },
      {
        displayName: 'Limit',
        name: 'limit',
        type: 'number',
        typeOptions: { minValue: 1, maxValue: 100 },
        default: 50,
        description: 'Number of templates to return (1–100).',
      },
    ],
  },
  // Log filters
  {
    displayName: 'Log Filters',
    name: 'logFilters',
    type: 'collection',
    placeholder: 'Add Filter',
    default: {},
    displayOptions: {
      show: {
        resource: ['template'],
        operation: ['getPdfLogs', 'getEmailLogs'],
      },
    },
    options: [
      {
        displayName: 'Status',
        name: 'status',
        type: 'options',
        options: [
          { name: 'All', value: '' },
          { name: 'Succeeded', value: 'succeeded' },
          { name: 'Failed', value: 'failed' },
          { name: 'Processing', value: 'processing' },
        ],
        default: '',
      },
      {
        displayName: 'Channel',
        name: 'channel',
        type: 'options',
        options: [
          { name: 'All', value: '' },
          { name: 'PDF', value: 'pdf' },
          { name: 'Email', value: 'email' },
        ],
        default: '',
        description: 'Channel filter (PDF template logs only).',
      },
      {
        displayName: 'Source',
        name: 'source',
        type: 'options',
        options: [
          { name: 'All', value: '' },
          { name: 'API', value: 'api' },
          { name: 'Agent', value: 'agent' },
          { name: 'Console', value: 'console' },
        ],
        default: '',
      },
      {
        displayName: 'Limit',
        name: 'limit',
        type: 'number',
        typeOptions: { minValue: 1, maxValue: 100 },
        default: 20,
        description: 'Maximum number of audit log entries to return (1–100).',
      },
    ],
  },
];
