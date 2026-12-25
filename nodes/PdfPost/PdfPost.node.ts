import {
  NodeConnectionTypes,
  NodeOperationError,
  type IDataObject,
  type IExecuteFunctions,
  type ILoadOptionsFunctions,
  type INodeExecutionData,
  type INodeListSearchResult,
  type INodeType,
  type INodeTypeDescription,
} from 'n8n-workflow';
import {
  PdfPostApiClient,
  PdfPostApiError,
  type QueryValue,
} from '../../lib/client';
import { JobPollTimeoutError, waitForJob, type JobResponse } from '../../lib/polling';
import { emailFields, emailOperations } from './descriptions/email';
import { jobFields, jobOperations } from './descriptions/job';
import { pdfFields, pdfOperations } from './descriptions/pdf';
import { templateFields, templateOperations } from './descriptions/template';
import { workspaceFields, workspaceOperations } from './descriptions/workspace';

interface TemplateListItem {
  templateId?: string;
  emailTemplateId?: string;
  name?: string;
  status?: string;
}

interface TemplateListResponse {
  items?: TemplateListItem[];
  nextCursor?: string | null;
}

function getClient(
  credentials: { apiKey?: unknown; baseUrl?: unknown },
): PdfPostApiClient {
  const apiKey = typeof credentials.apiKey === 'string' ? credentials.apiKey : '';
  const baseUrl = typeof credentials.baseUrl === 'string' ? credentials.baseUrl : undefined;
  return new PdfPostApiClient({ apiKey, baseUrl });
}

function parseJsonValue(raw: unknown, label: string, itemIndex: number, executeFns: IExecuteFunctions): unknown {
  if (raw === undefined || raw === null || raw === '') return undefined;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return undefined;
    try {
      return JSON.parse(trimmed);
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      throw new NodeOperationError(
        executeFns.getNode(),
        `Invalid JSON in "${label}": ${detail}`,
        { itemIndex },
      );
    }
  }
  return raw;
}

function parseJsonObject(
  raw: unknown,
  label: string,
  required: boolean,
  executeFns: IExecuteFunctions,
  itemIndex: number,
): Record<string, unknown> {
  const parsed = parseJsonValue(raw, label, itemIndex, executeFns);
  if (parsed === undefined) {
    if (required) {
      throw new NodeOperationError(executeFns.getNode(), `"${label}" is required and must be a JSON object.`, {
        itemIndex,
      });
    }
    return {};
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new NodeOperationError(executeFns.getNode(), `"${label}" must be a JSON object.`, { itemIndex });
  }
  return parsed as Record<string, unknown>;
}

function parseJsonArray(
  raw: unknown,
  label: string,
  allowEmpty: boolean,
  executeFns: IExecuteFunctions,
  itemIndex: number,
): unknown[] {
  const parsed = parseJsonValue(raw, label, itemIndex, executeFns);
  if (!Array.isArray(parsed)) {
    throw new NodeOperationError(executeFns.getNode(), `"${label}" must be a JSON array.`, { itemIndex });
  }
  if (!allowEmpty && parsed.length === 0) {
    throw new NodeOperationError(executeFns.getNode(), `"${label}" must be a non-empty JSON array.`, { itemIndex });
  }
  return parsed;
}

function parseOptionalString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

function parseCcList(raw: unknown): string[] | undefined {
  if (typeof raw !== 'string') return undefined;
  const list = raw
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
  return list.length > 0 ? list : undefined;
}

function readResourceLocator(executeFns: IExecuteFunctions, paramName: string, itemIndex: number): string {
  const value = executeFns.getNodeParameter(paramName, itemIndex, '') as string | { value?: string };
  const resolved = typeof value === 'string' ? value.trim() : (value?.value ?? '').trim();
  if (!resolved) {
    throw new NodeOperationError(executeFns.getNode(), `Parameter "${paramName}" is required.`, { itemIndex });
  }
  return resolved;
}

function compactObject(obj: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) out[key] = value;
  }
  return out;
}

async function listTemplatesForSearch(
  loadFns: ILoadOptionsFunctions,
  path: '/templates' | '/email-templates',
  idField: 'templateId' | 'emailTemplateId',
  status: 'enabled' | 'all',
  filter?: string,
  paginationToken?: string,
): Promise<INodeListSearchResult> {
  const credentials = await loadFns.getCredentials('pdfPostApi');
  const client = getClient(credentials);
  const query: Record<string, QueryValue> = {
    status,
    limit: 50,
    q: filter?.trim() || undefined,
    cursor: paginationToken?.trim() || undefined,
  };
  const res = await client.requestJson<TemplateListResponse>('GET', path, { query });
  const items = res.data.items ?? [];
  return {
    results: items
      .map((item) => {
        const id = item[idField] ?? '';
        const name = item.name ? `${item.name}${item.status && item.status !== 'enabled' ? ` (${item.status})` : ''}` : id;
        return { name, value: id };
      })
      .filter((entry) => Boolean(entry.value)),
    paginationToken: res.data.nextCursor ?? undefined,
  };
}

export class PdfPost implements INodeType {
  description: INodeTypeDescription = {
    displayName: 'PDFPost',
    name: 'pdfPost',
    icon: 'file:pdfpost.svg',
    group: ['transform'],
    version: 1,
    subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
    description:
      'Render PDFs, deliver emails with PDF attachments, validate schemas, upload temporary render images, and inspect templates, logs, jobs, and quota via PDFPost Open API.',
    defaults: {
      name: 'PDFPost',
    },
    inputs: [NodeConnectionTypes.Main],
    outputs: [NodeConnectionTypes.Main],
    usableAsTool: true,
    credentials: [
      {
        name: 'pdfPostApi',
        required: true,
      },
    ],
    properties: [
      {
        displayName: 'Resource',
        name: 'resource',
        type: 'options',
        noDataExpression: true,
        options: [
          { name: 'PDF', value: 'pdf' },
          { name: 'Email', value: 'email' },
          { name: 'Job', value: 'job' },
          { name: 'Template', value: 'template' },
          { name: 'Workspace', value: 'workspace' },
        ],
        default: 'pdf',
      },
      ...pdfOperations,
      ...pdfFields,
      ...emailOperations,
      ...emailFields,
      ...jobOperations,
      ...jobFields,
      ...templateOperations,
      ...templateFields,
      ...workspaceOperations,
      ...workspaceFields,
    ],
  };

  methods = {
    listSearch: {
      async searchEnabledPdfTemplates(
        this: ILoadOptionsFunctions,
        filter?: string,
        paginationToken?: string,
      ): Promise<INodeListSearchResult> {
        return listTemplatesForSearch(this, '/templates', 'templateId', 'enabled', filter, paginationToken);
      },
      async searchAllPdfTemplates(
        this: ILoadOptionsFunctions,
        filter?: string,
        paginationToken?: string,
      ): Promise<INodeListSearchResult> {
        return listTemplatesForSearch(this, '/templates', 'templateId', 'all', filter, paginationToken);
      },
      async searchEnabledEmailTemplates(
        this: ILoadOptionsFunctions,
        filter?: string,
        paginationToken?: string,
      ): Promise<INodeListSearchResult> {
        return listTemplatesForSearch(this, '/email-templates', 'emailTemplateId', 'enabled', filter, paginationToken);
      },
      async searchAllEmailTemplates(
        this: ILoadOptionsFunctions,
        filter?: string,
        paginationToken?: string,
      ): Promise<INodeListSearchResult> {
        return listTemplatesForSearch(this, '/email-templates', 'emailTemplateId', 'all', filter, paginationToken);
      },
    },
  };

  async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
    const items = this.getInputData();
    const returnData: INodeExecutionData[] = [];
    const credentials = await this.getCredentials('pdfPostApi');
    const client = getClient(credentials);

    for (let i = 0; i < items.length; i++) {
      try {
        const resource = this.getNodeParameter('resource', i) as string;
        const operation = this.getNodeParameter('operation', i) as string;
        const result = await executeOperation(this, client, resource, operation, i);
        returnData.push({
          ...result,
          pairedItem: { item: i },
        });
      } catch (error) {
        if (this.continueOnFail()) {
          const errorJson: IDataObject = {
            error: error instanceof Error ? error.message : String(error),
          };
          if (error instanceof PdfPostApiError) {
            Object.assign(errorJson, error.toStructured());
          } else if (error instanceof JobPollTimeoutError) {
            errorJson.error = 'poll_timeout';
            errorJson.message = error.message;
            errorJson.jobId = error.jobId;
            if (error.lastJob) errorJson.lastJob = error.lastJob as IDataObject;
          }
          returnData.push({
            json: errorJson,
            pairedItem: { item: i },
          });
          continue;
        }
        if (error instanceof NodeOperationError) throw error;
        if (error instanceof PdfPostApiError) {
          throw new NodeOperationError(this.getNode(), error.message, {
            itemIndex: i,
            description: JSON.stringify(error.toStructured()),
          });
        }
        if (error instanceof JobPollTimeoutError) {
          throw new NodeOperationError(this.getNode(), error.message, {
            itemIndex: i,
            description: JSON.stringify({
              jobId: error.jobId,
              lastStatus: error.lastJob?.status ?? null,
            }),
          });
        }
        throw new NodeOperationError(
          this.getNode(),
          error instanceof Error ? error.message : String(error),
          { itemIndex: i },
        );
      }
    }

    return [returnData];
  }
}

async function attachJobArtifactIfRequested(
  executeFns: IExecuteFunctions,
  client: PdfPostApiClient,
  job: JobResponse,
  binaryPropName: string,
  itemIndex: number,
): Promise<INodeExecutionData> {
  const url = typeof job.downloadUrl === 'string' ? job.downloadUrl.trim() : '';
  if (!url || job.artifactExpired === true) {
    return { json: job as IDataObject };
  }
  const artifact = await client.downloadArtifact(url);
  const filename =
    (typeof job.downloadFilename === 'string' && job.downloadFilename.trim()) ||
    artifact.filename ||
    `pdfpost-${job.jobId || 'batch'}.zip`;
  const binaryData = await executeFns.helpers.prepareBinaryData(
    Buffer.from(artifact.bytes),
    filename,
    artifact.contentType || 'application/zip',
  );
  if (!binaryData) {
    throw new NodeOperationError(executeFns.getNode(), 'Failed to prepare ZIP binary data.', { itemIndex });
  }
  return {
    json: {
      ...(job as IDataObject),
      downloadedFilename: filename,
      downloadedBytes: artifact.bytes.byteLength,
    },
    binary: {
      [binaryPropName]: binaryData,
    },
  };
}

async function executeOperation(
  executeFns: IExecuteFunctions,
  client: PdfPostApiClient,
  resource: string,
  operation: string,
  i: number,
): Promise<INodeExecutionData> {
  if (resource === 'pdf') {
    if (operation === 'render') {
      const templateId = readResourceLocator(executeFns, 'templateId', i);
      const data = parseJsonObject(executeFns.getNodeParameter('data', i), 'Data', true, executeFns, i);
      const output = executeFns.getNodeParameter('output', i, 'stream') as 'stream' | 'artifact';
      const opts = executeFns.getNodeParameter('additionalOptions', i, {}) as IDataObject;
      const body = compactObject({
        templateId,
        versionId: parseOptionalString(opts.versionId),
        batchToken: parseOptionalString(opts.batchToken),
        data,
        filename: parseOptionalString(opts.filename),
        output,
      });
      const idempotencyKey = parseOptionalString(opts.idempotencyKey);

      if (output === 'artifact') {
        const res = await client.requestJson<IDataObject>('POST', '/render', { body, idempotencyKey });
        return { json: res.data };
      }

      const binaryPropName = (executeFns.getNodeParameter('outputBinaryPropertyName', i, 'data') as string).trim() || 'data';
      const res = await client.requestPdf('/render', { body, idempotencyKey });
      const filename =
        res.pdf.filename ||
        parseOptionalString(opts.filename) ||
        `${templateId}.pdf`;
      const finalFilename = filename.toLowerCase().endsWith('.pdf') ? filename : `${filename}.pdf`;
      const binaryData = await executeFns.helpers.prepareBinaryData(
        Buffer.from(res.bytes),
        finalFilename,
        'application/pdf',
      );
      return {
        json: compactObject({
          requestId: res.meta.requestId,
          templateId,
          templateVersionId: res.pdf.templateVersionId,
          filename: finalFilename,
          pageCount: res.pdf.pageCount,
          renderMs: res.pdf.renderMs,
          pdfBytes: res.pdf.pdfBytes ?? res.bytes.byteLength,
          billedPdf: res.pdf.billedPdf,
          idempotentReplay: res.pdf.idempotentReplay ?? false,
          output: 'stream',
        }) as IDataObject,
        binary: {
          [binaryPropName]: binaryData,
        },
      };
    }

    if (operation === 'renderBatch') {
      const templateId = readResourceLocator(executeFns, 'templateId', i);
      const data = parseJsonArray(executeFns.getNodeParameter('batchData', i), 'Batch Data', false, executeFns, i);
      const opts = executeFns.getNodeParameter('additionalOptions', i, {}) as IDataObject;
      const body = compactObject({
        templateId,
        versionId: parseOptionalString(opts.versionId),
        batchToken: parseOptionalString(opts.batchToken),
        data,
        filename: parseOptionalString(opts.filename),
        filenameRule: parseOptionalString(opts.filenameRule),
      });
      const res = await client.requestJson<JobResponse>('POST', '/render/batch', {
        body,
        idempotencyKey: parseOptionalString(opts.idempotencyKey),
      });
      const wait = executeFns.getNodeParameter('waitForCompletion', i, false) as boolean;
      if (!wait) return { json: res.data as IDataObject };

      const pollIntervalSecs = executeFns.getNodeParameter('pollIntervalSeconds', i, 2) as number;
      const pollTimeoutSecs = executeFns.getNodeParameter('pollTimeoutSeconds', i, 120) as number;
      const job = await waitForJob(client, res.data.jobId, {
        pollIntervalMs: pollIntervalSecs * 1000,
        pollTimeoutMs: pollTimeoutSecs * 1000,
      });

      const downloadZip = executeFns.getNodeParameter('downloadZip', i, false) as boolean;
      if (downloadZip) {
        const binaryPropName = (executeFns.getNodeParameter('outputBinaryPropertyName', i, 'data') as string).trim() || 'data';
        return attachJobArtifactIfRequested(executeFns, client, job, binaryPropName, i);
      }
      return { json: job as IDataObject };
    }

    if (operation === 'validate') {
      const templateId = readResourceLocator(executeFns, 'templateId', i);
      const rawValidateData = parseJsonValue(
        executeFns.getNodeParameter('validateData', i),
        'Data',
        i,
        executeFns,
      );
      if (rawValidateData === undefined || typeof rawValidateData !== 'object' || rawValidateData === null) {
        throw new NodeOperationError(
          executeFns.getNode(),
          '"Data" must be a JSON object or non-empty array of objects.',
          { itemIndex: i },
        );
      }
      const strict = executeFns.getNodeParameter('strict', i, false) as boolean;
      const opts = executeFns.getNodeParameter('additionalOptions', i, {}) as IDataObject;
      const body = compactObject({
        templateId,
        versionId: parseOptionalString(opts.versionId),
        batchToken: parseOptionalString(opts.batchToken),
        data: rawValidateData,
        strict,
      });
      const res = await client.requestJson<IDataObject>('POST', '/validate', { body });
      return { json: res.data };
    }

    if (operation === 'uploadTempImage') {
      const binaryPropName = (executeFns.getNodeParameter('binaryPropertyName', i, 'data') as string).trim() || 'data';
      const uploadOpts = executeFns.getNodeParameter('uploadOptions', i, {}) as IDataObject;
      const binaryMeta = executeFns.helpers.assertBinaryData(i, binaryPropName);
      const buffer = await executeFns.helpers.getBinaryDataBuffer(i, binaryPropName);
      const contentType = parseOptionalString(uploadOpts.contentType) || binaryMeta.mimeType || '';
      const clientRef = parseOptionalString(uploadOpts.clientRef) || binaryMeta.fileName || 'upload';
      const existingBatchToken = parseOptionalString(uploadOpts.existingBatchToken);

      const uploaded = await client.uploadTempImage({
        bytes: new Uint8Array(buffer),
        contentType,
        clientRef,
        existingBatchToken,
      });
      return { json: uploaded as unknown as IDataObject };
    }
  }

  if (resource === 'email') {
    if (operation === 'deliver' || operation === 'deliverBatch') {
      const emailTemplateId = readResourceLocator(executeFns, 'emailTemplateId', i);
      const opts = executeFns.getNodeParameter('emailOptions', i, {}) as IDataObject;

      const common = compactObject({
        emailTemplateId,
        versionId: parseOptionalString(opts.versionId),
        channelId: parseOptionalString(opts.channelId),
        routingRuleId: parseOptionalString(opts.routingRuleId),
      });

      const idempotencyKey = parseOptionalString(opts.idempotencyKey);
      let res;
      if (operation === 'deliver') {
        const to = (executeFns.getNodeParameter('to', i) as string).trim();
        const data = parseJsonObject(executeFns.getNodeParameter('data', i, '{}'), 'Email Data', false, executeFns, i);
        const attachmentsRaw = executeFns.getNodeParameter('attachments', i, '');
        const attachments =
          attachmentsRaw !== undefined && attachmentsRaw !== null && attachmentsRaw !== ''
            ? parseJsonArray(attachmentsRaw, 'Attachments Data', true, executeFns, i)
            : undefined;
        res = await client.requestJson<JobResponse>('POST', '/deliver', {
          body: compactObject({
            ...common,
            to,
            cc: parseCcList(opts.cc),
            replyTo: parseOptionalString(opts.replyTo),
            data,
            attachments,
          }),
          idempotencyKey,
        });
      } else {
        const recipients = parseJsonArray(
          executeFns.getNodeParameter('recipients', i),
          'Recipients',
          false,
          executeFns,
          i,
        );
        res = await client.requestJson<JobResponse>('POST', '/deliver/batch', {
          body: compactObject({
            ...common,
            recipients,
          }),
          idempotencyKey,
        });
      }

      const wait = executeFns.getNodeParameter('waitForCompletion', i, false) as boolean;
      if (!wait) return { json: res.data as IDataObject };

      const pollIntervalSecs = executeFns.getNodeParameter('pollIntervalSeconds', i, 2) as number;
      const pollTimeoutSecs = executeFns.getNodeParameter('pollTimeoutSeconds', i, 120) as number;
      const job = await waitForJob(client, res.data.jobId, {
        pollIntervalMs: pollIntervalSecs * 1000,
        pollTimeoutMs: pollTimeoutSecs * 1000,
      });
      return { json: job as IDataObject };
    }
  }

  if (resource === 'job' && operation === 'get') {
    const jobId = (executeFns.getNodeParameter('jobId', i) as string).trim();
    if (!jobId) {
      throw new NodeOperationError(executeFns.getNode(), '"Job ID" is required.', { itemIndex: i });
    }
    const res = await client.requestJson<JobResponse>('GET', `/jobs/${encodeURIComponent(jobId)}`);
    const downloadArtifact = executeFns.getNodeParameter('downloadArtifact', i, false) as boolean;
    if (downloadArtifact) {
      const binaryPropName = (executeFns.getNodeParameter('outputBinaryPropertyName', i, 'data') as string).trim() || 'data';
      return attachJobArtifactIfRequested(executeFns, client, res.data, binaryPropName, i);
    }
    return { json: res.data as IDataObject };
  }

  if (resource === 'template') {
    if (operation === 'listPdf') {
      const filters = executeFns.getNodeParameter('filters', i, {}) as IDataObject;
      const res = await client.requestJson<IDataObject>('GET', '/templates', {
        query: {
          q: parseOptionalString(filters.q),
          category: parseOptionalString(filters.category),
          status: parseOptionalString(filters.status),
          cursor: parseOptionalString(filters.cursor),
          limit: typeof filters.limit === 'number' ? filters.limit : undefined,
        },
      });
      return { json: res.data };
    }
    if (operation === 'getPdf') {
      const templateId = readResourceLocator(executeFns, 'templateId', i);
      const res = await client.requestJson<IDataObject>('GET', `/templates/${encodeURIComponent(templateId)}`);
      return { json: res.data };
    }
    if (operation === 'getPdfLogs') {
      const templateId = readResourceLocator(executeFns, 'templateId', i);
      const filters = executeFns.getNodeParameter('logFilters', i, {}) as IDataObject;
      const res = await client.requestJson<IDataObject>('GET', `/templates/${encodeURIComponent(templateId)}/logs`, {
        query: {
          status: parseOptionalString(filters.status),
          channel: parseOptionalString(filters.channel),
          source: parseOptionalString(filters.source),
          limit: typeof filters.limit === 'number' ? filters.limit : undefined,
        },
      });
      return { json: res.data };
    }
    if (operation === 'listEmail') {
      const filters = executeFns.getNodeParameter('filters', i, {}) as IDataObject;
      const res = await client.requestJson<IDataObject>('GET', '/email-templates', {
        query: {
          q: parseOptionalString(filters.q),
          status: parseOptionalString(filters.status),
          cursor: parseOptionalString(filters.cursor),
          limit: typeof filters.limit === 'number' ? filters.limit : undefined,
        },
      });
      return { json: res.data };
    }
    if (operation === 'getEmail') {
      const emailTemplateId = readResourceLocator(executeFns, 'emailTemplateId', i);
      const versionId = parseOptionalString(executeFns.getNodeParameter('versionId', i, ''));
      const res = await client.requestJson<IDataObject>(
        'GET',
        `/email-templates/${encodeURIComponent(emailTemplateId)}`,
        { query: { versionId } },
      );
      return { json: res.data };
    }
    if (operation === 'getEmailLogs') {
      const emailTemplateId = readResourceLocator(executeFns, 'emailTemplateId', i);
      const filters = executeFns.getNodeParameter('logFilters', i, {}) as IDataObject;
      const res = await client.requestJson<IDataObject>(
        'GET',
        `/email-templates/${encodeURIComponent(emailTemplateId)}/logs`,
        {
          query: {
            status: parseOptionalString(filters.status),
            source: parseOptionalString(filters.source),
            limit: typeof filters.limit === 'number' ? filters.limit : undefined,
          },
        },
      );
      return { json: res.data };
    }
  }

  if (resource === 'workspace') {
    if (operation === 'get') {
      const res = await client.requestJson<IDataObject>('GET', '/workspace');
      return { json: res.data };
    }
    if (operation === 'getOverview') {
      const range = executeFns.getNodeParameter('range', i, '7d') as string;
      const tz = parseOptionalString(executeFns.getNodeParameter('tz', i, 'UTC')) ?? 'UTC';
      const res = await client.requestJson<IDataObject>('GET', '/overview', { query: { range, tz } });
      return { json: res.data };
    }
  }

  throw new NodeOperationError(
    executeFns.getNode(),
    `Unsupported resource/operation: ${resource}.${operation}`,
    { itemIndex: i },
  );
}
