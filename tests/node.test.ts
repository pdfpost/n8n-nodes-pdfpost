import http from 'node:http';
import type { AddressInfo } from 'node:net';
import type { IExecuteFunctions, ILoadOptionsFunctions } from 'n8n-workflow';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PdfPostApi } from '../credentials/PdfPostApi.credentials';
import { PdfPost } from '../nodes/PdfPost/PdfPost.node';

const VALID_KEY = `ppk_${'C'.repeat(43)}`;

let server: http.Server;
let baseUrl: string;
let lastRequests: Array<{ method: string; url: string; headers: http.IncomingHttpHeaders; body: string }> = [];
let jobPollCount = 0;

function createExecuteContext(
  params: Record<string, unknown>,
  options?: {
    continueOnFail?: boolean;
    binary?: Record<string, { mimeType: string; fileName: string; buffer: Buffer }>;
  },
): IExecuteFunctions {
  return {
    getInputData: () => [{ json: {} }],
    getCredentials: async () => ({ apiKey: VALID_KEY, baseUrl }),
    getNodeParameter: (name: string, _index: number, fallback?: unknown) =>
      name in params ? params[name] : fallback,
    getNode: () => ({ name: 'PDFPost', type: 'n8n-nodes-pdfpost.pdfPost', parameters: {} }),
    continueOnFail: () => Boolean(options?.continueOnFail),
    helpers: {
      prepareBinaryData: async (buffer: Buffer, fileName?: string, mimeType?: string) => ({
        data: buffer.toString('base64'),
        fileName,
        mimeType: mimeType || 'application/octet-stream',
      }),
      assertBinaryData: (_index: number, prop: string) => {
        const entry = options?.binary?.[prop];
        if (!entry) throw new Error(`Missing binary property ${prop}`);
        return { mimeType: entry.mimeType, fileName: entry.fileName, data: '' };
      },
      getBinaryDataBuffer: async (_index: number, prop: string) => {
        const entry = options?.binary?.[prop];
        if (!entry) throw new Error(`Missing binary property ${prop}`);
        return entry.buffer;
      },
    },
  } as unknown as IExecuteFunctions;
}

function createLoadContext(): ILoadOptionsFunctions {
  return {
    getCredentials: async () => ({ apiKey: VALID_KEY, baseUrl }),
  } as unknown as ILoadOptionsFunctions;
}

beforeAll(async () => {
  server = http.createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const body = Buffer.concat(chunks).toString('utf8');
    const url = req.url || '/';
    lastRequests.push({ method: req.method || 'GET', url, headers: req.headers, body });

    if (url.startsWith('/r2-put')) {
      res.writeHead(200, { etag: '"mock-etag"' });
      res.end();
      return;
    }

    if (url.startsWith('/r2-zip')) {
      res.writeHead(200, {
        'content-type': 'application/zip',
        'content-disposition': 'attachment; filename="invoices.zip"',
      });
      res.end(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
      return;
    }

    const sendJson = (status: number, data: unknown) => {
      res.writeHead(status, { 'content-type': 'application/json', 'x-request-id': 'req-mock' });
      res.end(JSON.stringify(data));
    };

    if (req.method === 'GET' && url === '/api/v1/workspace') {
      sendJson(200, { workspace: { id: 'ws1', planCode: 'pro' } });
      return;
    }
    if (req.method === 'GET' && url.startsWith('/api/v1/overview')) {
      sendJson(200, { range: '7d', tz: 'Asia/Shanghai', pdf: { count: 12 } });
      return;
    }
    const pathname = url.split('?')[0];
    if (req.method === 'GET' && pathname === '/api/v1/templates') {
      sendJson(200, { items: [{ templateId: 'T1', name: 'Invoice', status: 'enabled' }], nextCursor: null });
      return;
    }
    if (req.method === 'GET' && pathname === '/api/v1/templates/T1') {
      sendJson(200, { templateId: 'T1', name: 'Invoice', inputSchema: {} });
      return;
    }
    if (req.method === 'GET' && pathname === '/api/v1/templates/T1/logs') {
      sendJson(200, { templateId: 'T1', items: [{ id: 'log1' }] });
      return;
    }
    if (req.method === 'GET' && pathname === '/api/v1/email-templates') {
      sendJson(200, { items: [{ emailTemplateId: 'E1', name: 'Welcome', status: 'enabled' }], nextCursor: null });
      return;
    }
    if (req.method === 'GET' && pathname === '/api/v1/email-templates/E1/logs') {
      sendJson(200, { emailTemplateId: 'E1', items: [{ id: 'elog1' }] });
      return;
    }
    if (req.method === 'GET' && pathname === '/api/v1/email-templates/E1') {
      sendJson(200, { emailTemplateId: 'E1', name: 'Welcome', routing: null });
      return;
    }
    if (req.method === 'POST' && url === '/api/v1/validate') {
      sendJson(200, { valid: true, errors: [] });
      return;
    }
    if (req.method === 'POST' && url === '/api/v1/render/batch-token') {
      sendJson(200, {
        batchId: 'b1',
        batchToken: 'tok1',
        putExpiresInSecs: 120,
        tokenExpiresInSecs: 900,
        slots: [
          {
            clientRef: 'logo.webp',
            fileId: 'f1',
            key: 'tmp:b1/f1.webp',
            uploadUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}/r2-put`,
            method: 'PUT',
            requiredHeaders: { 'content-type': 'image/webp', 'content-length': '4' },
          },
        ],
      });
      return;
    }
    if (req.method === 'POST' && url === '/api/v1/render') {
      const parsed = JSON.parse(body);
      if (parsed.output === 'artifact') {
        sendJson(200, {
          requestId: 'req-art',
          templateId: 'T1',
          downloadFilename: 'CI-1.pdf',
          downloadUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}/r2-zip`,
          artifactExpiresAt: '2027-01-01T00:00:00Z',
          artifactExpired: false,
        });
        return;
      }
      res.writeHead(200, {
        'content-type': 'application/pdf',
        'content-disposition': 'attachment; filename="CI-1.pdf"',
        'x-request-id': 'req-stream',
        'x-template-version-id': 'V1',
        'x-page-count': '2',
        'x-render-ms': '20',
        'x-pdf-bytes': '5',
        'x-billed-pdf': '1',
      });
      res.end(Buffer.from('%PDF-'));
      return;
    }
    if (req.method === 'POST' && url === '/api/v1/render/batch') {
      jobPollCount = 0;
      sendJson(202, { jobId: 'JB1', status: 'queued', total: 2 });
      return;
    }
    if (req.method === 'POST' && url === '/api/v1/deliver') {
      jobPollCount = 0;
      sendJson(202, { jobId: 'JD1', status: 'queued', total: 1 });
      return;
    }
    if (req.method === 'POST' && url === '/api/v1/deliver/batch') {
      sendJson(202, { jobId: 'JDB1', status: 'queued', total: 2 });
      return;
    }
    if (req.method === 'GET' && url === '/api/v1/jobs/JB_DONE') {
      sendJson(200, {
        jobId: 'JB_DONE',
        status: 'succeeded',
        downloadFilename: 'invoices.zip',
        downloadUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}/r2-zip`,
        artifactExpired: false,
      });
      return;
    }
    if (req.method === 'GET' && url === '/api/v1/jobs/JB1') {
      jobPollCount++;
      if (jobPollCount === 1) {
        sendJson(200, { jobId: 'JB1', status: 'processing', progressPct: 50 });
        return;
      }
      sendJson(200, {
        jobId: 'JB1',
        status: 'succeeded',
        downloadFilename: 'invoices.zip',
        downloadUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}/r2-zip`,
        artifactExpired: false,
      });
      return;
    }
    if (req.method === 'GET' && url === '/api/v1/jobs/JD1') {
      sendJson(200, { jobId: 'JD1', status: 'succeeded', messageId: 're_123' });
      return;
    }
    if (req.method === 'GET' && url === '/api/v1/jobs/MISSING') {
      sendJson(404, { error: 'not_found', message: 'Job not found' });
      return;
    }
    sendJson(404, { error: 'not_found', message: `Unhandled route ${req.method} ${url}` });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1`;
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
});

describe('PdfPost node metadata and credential', () => {
  it('exposes usableAsTool=true and agent attribution on credential test', () => {
    const node = new PdfPost();
    expect(node.description.usableAsTool).toBe(true);
    const cred = new PdfPostApi();
    expect(cred.authenticate.properties.headers?.['X-PDFPost-Source']).toBe('agent');
    expect(cred.test.request.url).toBe('/workspace');
    expect(cred.test.request.headers?.['X-PDFPost-Source']).toBe('agent');
  });
});

describe('PdfPost node all 15 operations & listSearch', () => {
  const node = new PdfPost();

  it('supports listSearch for PDF and email templates', async () => {
    const ctx = createLoadContext();
    const pdfRes = await node.methods.listSearch.searchEnabledPdfTemplates.call(ctx);
    expect(pdfRes.results).toEqual([{ name: 'Invoice', value: 'T1' }]);
    const emailRes = await node.methods.listSearch.searchAllEmailTemplates.call(ctx);
    expect(emailRes.results).toEqual([{ name: 'Welcome', value: 'E1' }]);
  });

  it('executes pdf.render stream and artifact modes', async () => {
    const [streamOut] = await node.execute.call(
      createExecuteContext({
        resource: 'pdf',
        operation: 'render',
        templateId: { mode: 'id', value: 'T1' },
        data: { invoiceNo: 'INV-1' },
        output: 'stream',
        outputBinaryPropertyName: 'pdf',
        additionalOptions: { idempotencyKey: 'k1' },
      }),
    );
    expect(streamOut[0].binary?.pdf.mimeType).toBe('application/pdf');
    expect(streamOut[0].binary?.pdf.fileName).toBe('CI-1.pdf');
    expect(streamOut[0].json.pageCount).toBe(2);

    const [artifactOut] = await node.execute.call(
      createExecuteContext({
        resource: 'pdf',
        operation: 'render',
        templateId: 'T1',
        data: '{"invoiceNo":"INV-1"}',
        output: 'artifact',
      }),
    );
    expect(artifactOut[0].json.downloadFilename).toBe('CI-1.pdf');
    expect(artifactOut[0].binary).toBeUndefined();
  });

  it('executes pdf.renderBatch with waitForCompletion + downloadZip', async () => {
    lastRequests = [];
    const [out] = await node.execute.call(
      createExecuteContext({
        resource: 'pdf',
        operation: 'renderBatch',
        templateId: 'T1',
        batchData: [{ a: 1 }, { a: 2 }],
        waitForCompletion: true,
        pollIntervalSeconds: 0.05,
        pollTimeoutSeconds: 5,
        downloadZip: true,
        outputBinaryPropertyName: 'zip',
      }),
    );
    expect(out[0].json.status).toBe('succeeded');
    expect(out[0].binary?.zip.mimeType).toBe('application/zip');
    expect(out[0].binary?.zip.fileName).toBe('invoices.zip');
    const r2Req = lastRequests.find((r) => r.url.startsWith('/r2-zip'));
    expect(r2Req?.headers.authorization).toBeUndefined();
    expect(r2Req?.headers['x-pdfpost-source']).toBeUndefined();
  });

  it('executes pdf.validate and pdf.uploadTempImage', async () => {
    const [valOut] = await node.execute.call(
      createExecuteContext({
        resource: 'pdf',
        operation: 'validate',
        templateId: 'T1',
        validateData: { a: 1 },
        strict: true,
      }),
    );
    expect(valOut[0].json.valid).toBe(true);

    lastRequests = [];
    const [upOut] = await node.execute.call(
      createExecuteContext(
        {
          resource: 'pdf',
          operation: 'uploadTempImage',
          binaryPropertyName: 'img',
          uploadOptions: {},
        },
        {
          binary: {
            img: { mimeType: 'image/webp', fileName: 'logo.webp', buffer: Buffer.from([1, 2, 3, 4]) },
          },
        },
      ),
    );
    expect(upOut[0].json.key).toBe('tmp:b1/f1.webp');
    const r2Put = lastRequests.find((r) => r.url.startsWith('/r2-put'));
    expect(r2Put?.headers.authorization).toBeUndefined();
  });

  it('executes email.deliver (with waitForCompletion) and email.deliverBatch', async () => {
    lastRequests = [];
    const [delOut] = await node.execute.call(
      createExecuteContext({
        resource: 'email',
        operation: 'deliver',
        emailTemplateId: 'E1',
        to: 'a@example.com',
        data: { customer: 'Alice' },
        attachments: JSON.stringify([{ pdfTemplateId: 'T1', data: { invoiceNo: 'CI-1' } }]),
        emailOptions: {
          cc: 'b@example.com, c@example.com',
        },
        waitForCompletion: true,
        pollIntervalSeconds: 0.05,
        pollTimeoutSeconds: 5,
      }),
    );
    expect(delOut[0].json.status).toBe('succeeded');
    expect(delOut[0].json.messageId).toBe('re_123');
    const deliverReq = lastRequests.find((r) => r.method === 'POST' && r.url === '/api/v1/deliver');
    expect(JSON.parse(deliverReq!.body)).toMatchObject({
      emailTemplateId: 'E1',
      to: 'a@example.com',
      cc: ['b@example.com', 'c@example.com'],
      data: { customer: 'Alice' },
      attachments: [{ pdfTemplateId: 'T1', data: { invoiceNo: 'CI-1' } }],
    });

    lastRequests = [];
    const [batchOut] = await node.execute.call(
      createExecuteContext({
        resource: 'email',
        operation: 'deliverBatch',
        emailTemplateId: 'E1',
        recipients: [
          {
            to: 'x@example.com',
            data: { customer: 'X' },
            attachments: [{ pdfTemplateId: 'T1', data: {} }],
          },
          {
            to: 'y@example.com',
            data: { customer: 'Y' },
            attachments: [{ pdfTemplateId: 'T1', data: { invoiceNo: 'CI-2' } }],
          },
        ],
        waitForCompletion: false,
      }),
    );
    expect(batchOut[0].json.jobId).toBe('JDB1');
    const batchReq = lastRequests.find((r) => r.method === 'POST' && r.url === '/api/v1/deliver/batch');
    const batchBody = JSON.parse(batchReq!.body);
    expect(batchBody).not.toHaveProperty('attachments');
    expect(batchBody.recipients[0].attachments).toEqual([{ pdfTemplateId: 'T1', data: {} }]);
    expect(batchBody.recipients[1].attachments).toEqual([{ pdfTemplateId: 'T1', data: { invoiceNo: 'CI-2' } }]);
  });

  it('executes job.get, template reads/logs, and workspace/overview', async () => {
    const [jobOut] = await node.execute.call(
      createExecuteContext({
        resource: 'job',
        operation: 'get',
        jobId: 'JB_DONE',
        downloadArtifact: true,
      }),
    );
    expect(jobOut[0].binary?.data.mimeType).toBe('application/zip');

    const [listPdf] = await node.execute.call(
      createExecuteContext({ resource: 'template', operation: 'listPdf', filters: { status: 'enabled' } }),
    );
    expect((listPdf[0].json.items as unknown[]).length).toBe(1);

    const [getPdf] = await node.execute.call(
      createExecuteContext({ resource: 'template', operation: 'getPdf', templateId: 'T1' }),
    );
    expect(getPdf[0].json.templateId).toBe('T1');

    const [pdfLogs] = await node.execute.call(
      createExecuteContext({ resource: 'template', operation: 'getPdfLogs', templateId: 'T1', logFilters: {} }),
    );
    expect((pdfLogs[0].json.items as unknown[]).length).toBe(1);

    const [listEmail] = await node.execute.call(
      createExecuteContext({ resource: 'template', operation: 'listEmail', filters: {} }),
    );
    expect((listEmail[0].json.items as unknown[]).length).toBe(1);

    const [getEmail] = await node.execute.call(
      createExecuteContext({ resource: 'template', operation: 'getEmail', emailTemplateId: 'E1', versionId: 'EV1' }),
    );
    expect(getEmail[0].json.emailTemplateId).toBe('E1');

    const [emailLogs] = await node.execute.call(
      createExecuteContext({ resource: 'template', operation: 'getEmailLogs', emailTemplateId: 'E1', logFilters: {} }),
    );
    expect((emailLogs[0].json.items as unknown[]).length).toBe(1);

    const [ws] = await node.execute.call(createExecuteContext({ resource: 'workspace', operation: 'get' }));
    expect((ws[0].json.workspace as Record<string, unknown>).id).toBe('ws1');

    const [ov] = await node.execute.call(
      createExecuteContext({ resource: 'workspace', operation: 'getOverview', range: '7d', tz: 'Asia/Shanghai' }),
    );
    expect(ov[0].json.tz).toBe('Asia/Shanghai');
  });

  it('supports continueOnFail with structured API error details', async () => {
    const [out] = await node.execute.call(
      createExecuteContext(
        { resource: 'job', operation: 'get', jobId: 'MISSING', downloadArtifact: false },
        { continueOnFail: true },
      ),
    );
    expect(out[0].json.error).toBe('not_found');
    expect(out[0].json.httpStatus).toBe(404);
    expect(out[0].json.requestId).toBe('req-mock');
  });
});
