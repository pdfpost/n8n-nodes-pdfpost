import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_BASE_URL,
  PdfPostApiClient,
  PdfPostApiError,
  USER_AGENT,
  normalizeBaseUrl,
  parseContentDispositionFilename,
  validateApiKey,
} from '../lib/client';

const VALID_KEY = `ppk_${'A'.repeat(43)}`;

describe('normalizeBaseUrl', () => {
  it('defaults to production API v1', () => {
    expect(normalizeBaseUrl()).toBe(DEFAULT_BASE_URL);
    expect(normalizeBaseUrl('')).toBe(DEFAULT_BASE_URL);
  });

  it('normalizes bare origin to /api/v1 and trims trailing slashes', () => {
    expect(normalizeBaseUrl('https://api.example.com')).toBe('https://api.example.com/api/v1');
    expect(normalizeBaseUrl('https://api.example.com/')).toBe('https://api.example.com/api/v1');
    expect(normalizeBaseUrl('http://127.0.0.1:8080/api/v1///')).toBe('http://127.0.0.1:8080/api/v1');
  });

  it('rejects non-http protocols, credentials, and query strings', () => {
    expect(() => normalizeBaseUrl('ftp://api.example.com')).toThrow(/protocol/i);
    expect(() => normalizeBaseUrl('https://user:pass@api.example.com')).toThrow(/credentials/i);
    expect(() => normalizeBaseUrl('https://api.example.com/api/v1?foo=bar')).toThrow(/query/i);
  });
});

describe('validateApiKey', () => {
  it('accepts valid 47-char ppk_ keys', () => {
    expect(validateApiKey(`  ${VALID_KEY}  `)).toBe(VALID_KEY);
  });

  it('rejects invalid key formats', () => {
    expect(() => validateApiKey('')).toThrow(/required/i);
    expect(() => validateApiKey('sk_1234')).toThrow(/format/i);
  });
});

describe('parseContentDispositionFilename', () => {
  it('parses RFC 5987 UTF-8 filename* and plain/quoted fallbacks', () => {
    expect(parseContentDispositionFilename("attachment; filename*=UTF-8''CI-2026-%E5%8F%91%E7%A5%A8.pdf")).toBe(
      'CI-2026-发票.pdf',
    );
    expect(parseContentDispositionFilename('attachment; filename="invoice.pdf"')).toBe('invoice.pdf');
    expect(parseContentDispositionFilename('attachment; filename=plain.pdf')).toBe('plain.pdf');
  });
});

describe('PdfPostApiClient', () => {
  it('sends Authorization, X-PDFPost-Source: agent, User-Agent, and Idempotency-Key', async () => {
    const captured: Array<{ url: string; headers: Headers; body?: string; redirect?: RequestRedirect }> = [];
    const fetchMock = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      captured.push({
        url: String(url),
        headers: new Headers(init?.headers),
        body: init?.body ? String(init.body) : undefined,
        redirect: init?.redirect,
      });
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: {
          'content-type': 'application/json',
          'x-request-id': 'req-123',
          'x-ratelimit-limit': '45',
          'x-ratelimit-remaining': '44',
          'x-ratelimit-reset': '60',
        },
      });
    });

    const client = new PdfPostApiClient({
      apiKey: VALID_KEY,
      baseUrl: 'https://api.pdfpost.app',
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    const res = await client.requestJson('POST', '/render', {
      body: { templateId: 'T1', data: { a: 1 }, output: 'artifact' },
      idempotencyKey: 'idem-abc',
    });

    expect(res.data).toEqual({ ok: true });
    expect(res.meta.requestId).toBe('req-123');
    expect(res.meta.rateLimit).toEqual({ limit: 45, remaining: 44, reset: 60 });
    expect(captured[0].url).toBe('https://api.pdfpost.app/api/v1/render');
    expect(captured[0].headers.get('authorization')).toBe(`Bearer ${VALID_KEY}`);
    expect(captured[0].headers.get('x-pdfpost-source')).toBe('agent');
    expect(captured[0].headers.get('user-agent')).toBe(USER_AGENT);
    expect(captured[0].headers.get('idempotency-key')).toBe('idem-abc');
    expect(captured[0].redirect).toBe('error');
  });

  it('parses stream PDF binary headers and filename', async () => {
    const pdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]);
    const fetchMock = vi.fn(async () =>
      new Response(pdfBytes, {
        status: 200,
        headers: {
          'content-type': 'application/pdf',
          'content-disposition': 'attachment; filename="CI-01.pdf"',
          'x-request-id': 'req-pdf',
          'x-template-version-id': 'V2',
          'x-page-count': '3',
          'x-render-ms': '42',
          'x-pdf-bytes': '5',
          'x-billed-pdf': '1',
          'x-idempotent-replay': 'true',
        },
      }),
    );

    const client = new PdfPostApiClient({
      apiKey: VALID_KEY,
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    const res = await client.requestPdf('/render', { body: { templateId: 'T1', data: {}, output: 'stream' } });

    expect(res.bytes).toEqual(pdfBytes);
    expect(res.pdf).toEqual({
      templateVersionId: 'V2',
      pageCount: 3,
      renderMs: 42,
      pdfBytes: 5,
      billedPdf: 1,
      idempotentReplay: true,
      filename: 'CI-01.pdf',
    });
  });

  it('surfaces actionable error hints on PdfPostApiError', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          error: 'insufficient_scope',
          message: 'Missing scope render',
          requiredScope: 'render',
        }),
        { status: 403, headers: { 'content-type': 'application/json', 'x-request-id': 'req-err' } },
      ),
    );
    const client = new PdfPostApiClient({
      apiKey: VALID_KEY,
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    await expect(client.requestJson('GET', '/workspace')).rejects.toMatchObject({
      name: 'PdfPostApiError',
      status: 403,
      code: 'insufficient_scope',
      hint: expect.stringContaining('render'),
    } satisfies Partial<PdfPostApiError>);
  });

  it('uploads temp images in 2 steps without sending auth headers to R2 PUT', async () => {
    const calls: Array<{ url: string; method: string; headers: Headers }> = [];
    const fetchMock = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const urlStr = String(url);
      calls.push({ url: urlStr, method: init?.method || 'GET', headers: new Headers(init?.headers) });
      if (urlStr.endsWith('/render/batch-token')) {
        return new Response(
          JSON.stringify({
            batchId: 'b123',
            batchToken: 'tok_xyz',
            putExpiresInSecs: 120,
            tokenExpiresInSecs: 900,
            slots: [
              {
                clientRef: 'logo.webp',
                fileId: 'f456',
                key: 'tmp:b123/f456.webp',
                uploadUrl: 'https://r2.example.com/tmp/render/b123/f456.webp?X-Amz-Signature=sig',
                method: 'PUT',
                requiredHeaders: {
                  'content-type': 'image/webp',
                  'content-length': '4',
                },
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response(null, { status: 200, headers: { etag: '"etag-1"' } });
    });

    const client = new PdfPostApiClient({
      apiKey: VALID_KEY,
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    const result = await client.uploadTempImage({
      bytes: new Uint8Array([1, 2, 3, 4]),
      contentType: 'image/webp',
      clientRef: 'logo.webp',
    });

    expect(result).toEqual({
      batchId: 'b123',
      batchToken: 'tok_xyz',
      key: 'tmp:b123/f456.webp',
      fileId: 'f456',
      clientRef: 'logo.webp',
      contentType: 'image/webp',
      contentLength: 4,
      etag: '"etag-1"',
      putExpiresInSecs: 120,
      tokenExpiresInSecs: 900,
    });
    expect(calls).toHaveLength(2);
    expect(calls[0].headers.get('authorization')).toBe(`Bearer ${VALID_KEY}`);
    expect(calls[0].headers.get('x-pdfpost-source')).toBe('agent');
    // Crucial: R2 PUT must NOT contain PDFPost credentials
    expect(calls[1].headers.get('authorization')).toBeNull();
    expect(calls[1].headers.get('x-pdfpost-source')).toBeNull();
    expect(calls[1].headers.get('content-type')).toBe('image/webp');
  });

  it('rejects unsupported temp image MIME types and empty buffers', async () => {
    const client = new PdfPostApiClient({ apiKey: VALID_KEY });
    await expect(
      client.uploadTempImage({ bytes: new Uint8Array([1]), contentType: 'image/png' }),
    ).rejects.toThrow(/image\/webp/);
    await expect(
      client.uploadTempImage({ bytes: new Uint8Array([]), contentType: 'image/webp' }),
    ).rejects.toThrow(/between 1/);
  });

  it('downloads R2 artifacts without sending PDFPost auth headers', async () => {
    let capturedHeaders: Headers | undefined;
    const fetchMock = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      capturedHeaders = new Headers(init?.headers);
      return new Response(new Uint8Array([0x50, 0x4b, 0x03, 0x04]), {
        status: 200,
        headers: {
          'content-type': 'application/zip',
          'content-disposition': 'attachment; filename="batch.zip"',
        },
      });
    });

    const client = new PdfPostApiClient({
      apiKey: VALID_KEY,
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    const artifact = await client.downloadArtifact('https://r2.example.com/artifacts/batch.zip?sig=1');
    expect(artifact.filename).toBe('batch.zip');
    expect(artifact.contentType).toBe('application/zip');
    expect(artifact.bytes.byteLength).toBe(4);
    expect(capturedHeaders?.get('authorization')).toBeNull();
    expect(capturedHeaders?.get('x-pdfpost-source')).toBeNull();
  });
});
