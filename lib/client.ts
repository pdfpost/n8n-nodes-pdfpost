export const PACKAGE_NAME = 'n8n-nodes-pdfpost';
export const PACKAGE_VERSION = '0.1.0';
export const USER_AGENT = `PDFPost-Agent/${PACKAGE_NAME}/${PACKAGE_VERSION}`;
export const SOURCE_HEADER = 'agent';
export const DEFAULT_BASE_URL = 'https://api.pdfpost.app/api/v1';
export const DEFAULT_TIMEOUT_MS = 60_000;
export const MAX_TEMP_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MiB

const API_KEY_PATTERN = /^ppk_[A-Za-z0-9_-]{43}$/;

export interface RateLimitInfo {
  limit?: number;
  remaining?: number;
  reset?: number;
}

export interface UpstreamMeta {
  httpStatus: number;
  requestId?: string;
  rateLimit?: RateLimitInfo;
  retryAfterSecs?: number;
}

export interface ApiJsonResponse<T = unknown> {
  status: number;
  data: T;
  meta: UpstreamMeta;
  headers: Headers;
}

export interface PdfBinaryMeta {
  templateVersionId?: string;
  renderMs?: number;
  pageCount?: number;
  pdfBytes?: number;
  billedPdf?: number;
  idempotentReplay?: boolean;
  filename?: string;
}

export interface ApiPdfResponse {
  bytes: Uint8Array;
  contentType: string;
  meta: UpstreamMeta;
  pdf: PdfBinaryMeta;
}

export interface TempImageUploadResult {
  batchId: string;
  batchToken: string;
  key: string;
  fileId: string;
  clientRef: string;
  contentType: 'image/webp' | 'image/svg+xml';
  contentLength: number;
  etag?: string;
  putExpiresInSecs?: number;
  tokenExpiresInSecs?: number;
}

export interface DownloadedArtifact {
  bytes: Uint8Array;
  contentType: string;
  filename?: string;
}

export type QueryValue = string | number | boolean | undefined | null;

export interface ApiRequestOptions {
  query?: Record<string, QueryValue>;
  body?: unknown;
  idempotencyKey?: string;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export interface PdfPostApiClientOptions {
  baseUrl?: string;
  apiKey: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function normalizeBaseUrl(raw?: string): string {
  const input = (raw ?? DEFAULT_BASE_URL).trim();
  if (!input) return DEFAULT_BASE_URL;

  let parsed: URL;
  try {
    parsed = new URL(input);
  } catch {
    throw new Error(`Invalid PDFPost baseUrl: "${input}". Must be a valid http(s) URL.`);
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Invalid PDFPost baseUrl protocol "${parsed.protocol}". Only http and https are allowed.`);
  }
  if (parsed.username || parsed.password) {
    throw new Error('PDFPost baseUrl must not include embedded credentials.');
  }
  if (parsed.search || parsed.hash) {
    throw new Error('PDFPost baseUrl must not include a query string or hash fragment.');
  }

  const trimmedPath = parsed.pathname.replace(/\/+$/, '');
  if (!trimmedPath || trimmedPath === '') {
    parsed.pathname = '/api/v1';
  } else {
    parsed.pathname = trimmedPath;
  }

  return parsed.toString().replace(/\/+$/, '');
}

export function validateApiKey(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error('PDFPost API key is required.');
  }
  if (!API_KEY_PATTERN.test(trimmed)) {
    throw new Error('Invalid PDFPost API key format. Expected `ppk_` followed by 43 base64url characters (47 total).');
  }
  return trimmed;
}

export function assertSafeHttpUrl(rawUrl: string, label: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(`Invalid ${label}: expected an absolute http(s) URL.`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Invalid ${label}: only http and https URLs are allowed.`);
  }
  return parsed;
}

export function formatErrorHint(code: string, status: number, body: Record<string, unknown>): string | undefined {
  switch (code) {
    case 'unauthorized':
    case 'invalid_api_key':
      return 'Check that your PDFPost API key is correct and belongs to this deployment.';
    case 'api_key_revoked':
      return 'This API key was revoked or its workspace was deleted. Create a new key in the PDFPost console.';
    case 'api_key_expired':
      return 'This API key has expired. Create a new key in the PDFPost console.';
    case 'insufficient_scope': {
      const required = typeof body.requiredScope === 'string' ? body.requiredScope : 'the required scope';
      return `Add scope \`${required}\` to this API key in the PDFPost console (Settings → API Keys).`;
    }
    case 'plan_email_not_supported':
      return 'Email templates and delivery require a Pro or Business plan. Upgrade in the PDFPost console.';
    case 'rate_limit_exceeded':
    case 'preview_rate_limit_exceeded': {
      const retry = typeof body.retryAfterSecs === 'number' ? body.retryAfterSecs : undefined;
      return retry !== undefined
        ? `Wait ${retry} second(s) before retrying.`
        : 'Wait for the rate-limit window to reset before retrying.';
    }
    case 'template_disabled':
    case 'email_template_disabled':
    case 'email_template_has_no_active_version':
    case 'template_has_no_active_version':
      return 'Rendering and delivery require an enabled template with a published active version. Publish it in the PDFPost console.';
    case 'template_version_not_published':
      return 'Only published/active versions can be rendered or delivered. Omit versionId to use the active version.';
    case 'not_found':
      return 'Resource not found in this workspace. Verify the ID using the list operation.';
    case 'invalid_template_params':
    case 'invalid_render_params':
      return 'Fix the request parameters described above; validation failures consume zero quota.';
    case 'schema_validation_failed':
      return 'Fix the data fields listed in the error response; schema validation failures consume zero quota.';
    case 'variable_schema_conflict':
      return 'An email variable conflicts with an attachment variable. Rename it or set attachment slot dataPath.';
    case 'batch_limit_exceeded':
      return 'Reduce the number of items/recipients to at most your plan maxBatchSize (Free 10 / Pro 100 / Business 200).';
    case 'quota_exceeded':
    case 'template_quota_exceeded':
    case 'mail_channel_quota_exceeded':
      return 'Workspace quota is exhausted for the current billing cycle. Check Get Workspace or upgrade.';
    case 'attachment_pdf_not_published':
      return 'Every attachment pdfTemplateId must refer to an enabled PDF template with a published version.';
    case 'attachments_size_exceeded':
      return 'Rendered PDF attachments exceed the 18 MiB combined limit.';
    case 'recipient_limit_exceeded':
      return 'A single email allows at most 11 recipients total (to + up to 10 cc).';
    case 'invalid_deliver_routing':
      return 'Specify only one of channelId or routingRuleId, or omit both to use the template default binding.';
    case 'email_template_routing_required':
      return 'Bind the email template to a mail channel or routing rule in the PDFPost console.';
    case 'render_batch_token_invalid':
      return 'The batchToken is invalid or expired. Upload the temporary image again to obtain a fresh batchToken.';
    case 'temp_asset_invalid_webp':
    case 'temp_asset_etag_mismatch':
    case 'temp_asset_too_large':
    case 'temp_asset_protocol_forbidden':
      return 'Temporary render images must be static image/webp or image/svg+xml (<= 5 MiB) uploaded via Upload Temp Image and referenced as tmp:{batchId}/{fileId}.{webp|svg}.';
    case 'asset_storage_not_configured':
      return 'R2 object storage is not configured on this PDFPost API deployment. Use output="stream" for single renders.';
    case 'artifact_write_failed':
      return 'PDFPost rendered the PDF but failed to write the artifact; quota reservation was released. Retry with an idempotencyKey or use output="stream".';
    case 'idempotency_key_payload_mismatch':
      return 'The Idempotency-Key was already used with a different request payload or output mode. Use a new key.';
    default:
      if (status === 401) return 'Verify your PDFPost API key.';
      if (status === 403) return 'Your API key scope or plan does not allow this action.';
      if (status === 429) return 'Rate limit exceeded; honor Retry-After before retrying.';
      return undefined;
  }
}

export class PdfPostApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly body: unknown;
  readonly meta: UpstreamMeta;
  readonly hint?: string;

  constructor(status: number, body: unknown, meta: UpstreamMeta) {
    const record = isRecord(body) ? body : {};
    const code = typeof record.error === 'string' && record.error ? record.error : `http_${status}`;
    const rawMessage =
      typeof record.message === 'string' && record.message
        ? record.message
        : `PDFPost API returned HTTP ${status}.`;
    const hint = formatErrorHint(code, status, record);
    const parts = [`PDFPost API error (HTTP ${status}, ${code}): ${rawMessage}`];
    if (meta.requestId) parts.push(`[requestId=${meta.requestId}]`);
    if (hint) parts.push(`Hint: ${hint}`);
    super(parts.join(' '));
    this.name = 'PdfPostApiError';
    this.status = status;
    this.code = code;
    this.body = body;
    this.meta = meta;
    this.hint = hint;
  }

  toStructured(): Record<string, unknown> {
    const base: Record<string, unknown> = isRecord(this.body)
      ? { ...this.body }
      : { error: this.code, message: this.message };
    base.httpStatus = this.status;
    if (this.meta.requestId && !('requestId' in base)) base.requestId = this.meta.requestId;
    if (this.meta.rateLimit) base.rateLimit = this.meta.rateLimit;
    if (this.meta.retryAfterSecs !== undefined) base.retryAfterSecs = this.meta.retryAfterSecs;
    if (this.hint) base.hint = this.hint;
    return base;
  }
}

export type TransportErrorKind = 'timeout' | 'network' | 'aborted' | 'invalid_response';

export class PdfPostTransportError extends Error {
  readonly kind: TransportErrorKind;
  readonly meta?: UpstreamMeta;

  constructor(kind: TransportErrorKind, message: string, meta?: UpstreamMeta) {
    super(message);
    this.name = 'PdfPostTransportError';
    this.kind = kind;
    this.meta = meta;
  }
}

function parseInteger(value: string | null): number | undefined {
  if (value === null) return undefined;
  const trimmed = value.trim();
  if (!/^-?\d+$/.test(trimmed)) return undefined;
  const parsed = Number(trimmed);
  return Number.isSafeInteger(parsed) ? parsed : undefined;
}

function parseRetryAfter(value: string | null): number | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  const seconds = parseInteger(trimmed);
  if (seconds !== undefined) return Math.max(0, seconds);
  const date = Date.parse(trimmed);
  if (Number.isNaN(date)) return undefined;
  return Math.max(0, Math.ceil((date - Date.now()) / 1000));
}

export function parseUpstreamMeta(status: number, headers: Headers): UpstreamMeta {
  const meta: UpstreamMeta = { httpStatus: status };
  const requestId = headers.get('x-request-id')?.trim();
  if (requestId) meta.requestId = requestId;

  const limit = parseInteger(headers.get('x-ratelimit-limit'));
  const remaining = parseInteger(headers.get('x-ratelimit-remaining'));
  const reset = parseInteger(headers.get('x-ratelimit-reset'));
  if (limit !== undefined || remaining !== undefined || reset !== undefined) {
    meta.rateLimit = { limit, remaining, reset };
  }

  const retryAfter = parseRetryAfter(headers.get('retry-after'));
  if (retryAfter !== undefined) meta.retryAfterSecs = retryAfter;
  return meta;
}

export function parseContentDispositionFilename(header: string | null): string | undefined {
  if (!header) return undefined;
  const extended = /filename\*\s*=\s*(?:UTF-8|utf-8)''([^;]+)/.exec(header);
  if (extended?.[1]) {
    try {
      return decodeURIComponent(extended[1].trim());
    } catch {
      // fall back to standard filename parameter
    }
  }
  const quoted = /filename\s*=\s*"((?:[^"\\]|\\.)*)"/i.exec(header);
  if (quoted?.[1]) return quoted[1].replace(/\\(.)/g, '$1');
  const plain = /filename\s*=\s*([^;]+)/i.exec(header);
  if (plain?.[1]) return plain[1].trim().replace(/^"|"$/g, '');
  return undefined;
}

function parsePdfHeaders(headers: Headers): PdfBinaryMeta {
  const pdf: PdfBinaryMeta = {};
  const templateVersionId = headers.get('x-template-version-id')?.trim();
  if (templateVersionId) pdf.templateVersionId = templateVersionId;
  const renderMs = parseInteger(headers.get('x-render-ms'));
  if (renderMs !== undefined) pdf.renderMs = renderMs;
  const pageCount = parseInteger(headers.get('x-page-count'));
  if (pageCount !== undefined) pdf.pageCount = pageCount;
  const pdfBytes = parseInteger(headers.get('x-pdf-bytes'));
  if (pdfBytes !== undefined) pdf.pdfBytes = pdfBytes;
  const billedPdf = parseInteger(headers.get('x-billed-pdf'));
  if (billedPdf !== undefined) pdf.billedPdf = billedPdf;
  if (headers.get('x-idempotent-replay')?.trim().toLowerCase() === 'true') pdf.idempotentReplay = true;
  const filename = parseContentDispositionFilename(headers.get('content-disposition'));
  if (filename) pdf.filename = filename;
  return pdf;
}

function buildUrl(baseUrl: string, path: string, query?: Record<string, QueryValue>): URL {
  if (!path.startsWith('/')) throw new Error('API path must start with `/`.');
  const url = new URL(`${baseUrl}${path}`);
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value === undefined || value === null || value === '') continue;
    url.searchParams.set(key, String(value));
  }
  return url;
}

function createAbortContext(timeoutMs: number, callerSignal?: AbortSignal) {
  const controller = new AbortController();
  let timedOut = false;
  const onCallerAbort = () => controller.abort();

  if (callerSignal) {
    if (callerSignal.aborted) controller.abort();
    else callerSignal.addEventListener('abort', onCallerAbort, { once: true });
  }

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  timer.unref?.();

  return {
    signal: controller.signal,
    timedOut: () => timedOut,
    callerAborted: () => Boolean(callerSignal?.aborted),
    cleanup: () => {
      clearTimeout(timer);
      if (callerSignal) callerSignal.removeEventListener('abort', onCallerAbort);
    },
  };
}

export class PdfPostApiClient {
  readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(options: PdfPostApiClientOptions) {
    this.baseUrl = normalizeBaseUrl(options.baseUrl);
    this.apiKey = validateApiKey(options.apiKey);
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  async requestJson<T = unknown>(
    method: 'GET' | 'POST' | 'PUT',
    path: string,
    options: ApiRequestOptions = {},
  ): Promise<ApiJsonResponse<T>> {
    return this.execute(method, path, options, 'application/json', async (response, meta) => {
      const headers = response.headers;
      const contentType = headers.get('content-type')?.toLowerCase() ?? '';
      if (response.status === 204) {
        return { status: response.status, data: {} as T, meta, headers };
      }
      const text = await response.text();
      if (!text.trim()) {
        return { status: response.status, data: {} as T, meta, headers };
      }
      if (!contentType.includes('json') && !text.trimStart().startsWith('{') && !text.trimStart().startsWith('[')) {
        throw new PdfPostTransportError(
          'invalid_response',
          `Expected JSON from PDFPost API but received ${contentType || 'an unknown content type'}.`,
          meta,
        );
      }
      try {
        return { status: response.status, data: JSON.parse(text) as T, meta, headers };
      } catch {
        throw new PdfPostTransportError('invalid_response', 'PDFPost API returned malformed JSON.', meta);
      }
    });
  }

  async requestPdf(path: string, options: ApiRequestOptions = {}): Promise<ApiPdfResponse> {
    return this.execute('POST', path, options, 'application/pdf', async (response, meta) => {
      const headers = response.headers;
      const contentType = headers.get('content-type')?.toLowerCase() ?? '';
      if (!contentType.includes('application/pdf')) {
        throw new PdfPostTransportError(
          'invalid_response',
          `Expected application/pdf from PDFPost API but received ${contentType || 'an unknown content type'}.`,
          meta,
        );
      }
      const buffer = await response.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      if (bytes.byteLength === 0) {
        throw new PdfPostTransportError('invalid_response', 'PDFPost API returned an empty PDF body.', meta);
      }
      return {
        bytes,
        contentType,
        meta,
        pdf: parsePdfHeaders(headers),
      };
    });
  }

  /**
   * 2-step ergonomic wrapper around POST /render/batch-token + R2 presigned PUT.
   * Never sends PDFPost Authorization or X-PDFPost-Source headers to the R2 URL.
   */
  async uploadTempImage(params: {
    bytes: Uint8Array;
    contentType: string;
    clientRef?: string;
    existingBatchToken?: string;
    timeoutMs?: number;
  }): Promise<TempImageUploadResult> {
    const mime = params.contentType.trim().toLowerCase();
    if (mime !== 'image/webp' && mime !== 'image/svg+xml') {
      throw new Error(
        `Unsupported temporary image contentType "${params.contentType}". Only image/webp (static) and image/svg+xml are allowed.`,
      );
    }
    const contentLength = params.bytes.byteLength;
    if (contentLength < 1 || contentLength > MAX_TEMP_IMAGE_BYTES) {
      throw new Error(
        `Temporary image size must be between 1 and ${MAX_TEMP_IMAGE_BYTES} bytes (5 MiB); got ${contentLength} bytes.`,
      );
    }

    const clientRef = (params.clientRef?.trim() || 'upload').slice(0, 120);
    const tokenRes = await this.requestJson<{
      batchId: string;
      batchToken: string;
      slots: Array<{
        clientRef: string;
        fileId: string;
        key?: string;
        uploadUrl: string;
        method?: string;
        requiredHeaders?: Record<string, string>;
      }>;
      putExpiresInSecs?: number;
      tokenExpiresInSecs?: number;
    }>('POST', '/render/batch-token', {
      body: {
        ...(params.existingBatchToken ? { existingBatchToken: params.existingBatchToken } : {}),
        files: [
          {
            clientRef,
            contentType: mime,
            contentLength,
          },
        ],
      },
      timeoutMs: params.timeoutMs,
    });

    const slot = tokenRes.data.slots?.[0];
    if (!slot || !slot.uploadUrl || !slot.key) {
      throw new PdfPostTransportError(
        'invalid_response',
        'PDFPost batch-token response did not include a valid upload slot and key.',
        tokenRes.meta,
      );
    }

    const uploadUrl = assertSafeHttpUrl(slot.uploadUrl, 'presigned uploadUrl');
    const putHeaders = new Headers();
    for (const [k, v] of Object.entries(slot.requiredHeaders ?? {})) {
      putHeaders.set(k, v);
    }
    if (!putHeaders.has('content-type')) putHeaders.set('content-type', mime);
    if (!putHeaders.has('content-length')) putHeaders.set('content-length', String(contentLength));

    const abort = createAbortContext(params.timeoutMs ?? this.timeoutMs);
    let putRes: Response;
    try {
      const bodyCopy = new Uint8Array(params.bytes.byteLength);
      bodyCopy.set(params.bytes);
      putRes = await this.fetchImpl(uploadUrl, {
        method: slot.method || 'PUT',
        headers: putHeaders,
        body: bodyCopy,
        signal: abort.signal,
        redirect: 'error',
      });
    } catch (error) {
      if (abort.timedOut()) {
        throw new PdfPostTransportError('timeout', 'Timed out while uploading temporary image to object storage.');
      }
      const detail = error instanceof Error ? error.message : String(error);
      throw new PdfPostTransportError('network', `Failed to upload temporary image to object storage (${detail}).`);
    } finally {
      abort.cleanup();
    }

    if (!putRes.ok) {
      const snippet = (await putRes.text().catch(() => '')).slice(0, 500);
      throw new PdfPostTransportError(
        'network',
        `Temporary image PUT to object storage failed with HTTP ${putRes.status}${snippet ? `: ${snippet}` : ''}.`,
        { httpStatus: putRes.status },
      );
    }

    return {
      batchId: tokenRes.data.batchId,
      batchToken: tokenRes.data.batchToken,
      key: slot.key,
      fileId: slot.fileId,
      clientRef: slot.clientRef,
      contentType: mime,
      contentLength,
      etag: putRes.headers.get('etag') ?? undefined,
      putExpiresInSecs: tokenRes.data.putExpiresInSecs,
      tokenExpiresInSecs: tokenRes.data.tokenExpiresInSecs,
    };
  }

  /**
   * Downloads an artifact from an R2 presigned downloadUrl without sending any
   * PDFPost Authorization or X-PDFPost-Source headers.
   */
  async downloadArtifact(downloadUrl: string, timeoutMs?: number): Promise<DownloadedArtifact> {
    const parsedUrl = assertSafeHttpUrl(downloadUrl, 'artifact downloadUrl');
    const abort = createAbortContext(timeoutMs ?? this.timeoutMs);
    try {
      let response: Response;
      try {
        response = await this.fetchImpl(parsedUrl, {
          method: 'GET',
          signal: abort.signal,
          redirect: 'follow',
        });
      } catch (error) {
        if (abort.timedOut()) {
          throw new PdfPostTransportError('timeout', 'Timed out while downloading artifact.');
        }
        const detail = error instanceof Error ? error.message : String(error);
        throw new PdfPostTransportError('network', `Failed to download artifact (${detail}).`);
      }

      if (!response.ok) {
        throw new PdfPostTransportError(
          'network',
          `Artifact download failed with HTTP ${response.status}.`,
          { httpStatus: response.status },
        );
      }

      const bytes = new Uint8Array(await response.arrayBuffer());
      if (bytes.byteLength === 0) {
        throw new PdfPostTransportError('invalid_response', 'Downloaded artifact body is empty.');
      }

      return {
        bytes,
        contentType: response.headers.get('content-type')?.split(';')[0]?.trim() || 'application/zip',
        filename: parseContentDispositionFilename(response.headers.get('content-disposition')),
      };
    } finally {
      abort.cleanup();
    }
  }

  private async execute<T>(
    method: 'GET' | 'POST' | 'PUT',
    path: string,
    options: ApiRequestOptions,
    accept: string,
    consume: (response: Response, meta: UpstreamMeta) => Promise<T>,
  ): Promise<T> {
    const url = buildUrl(this.baseUrl, path, options.query);
    const headers = new Headers();
    headers.set('Authorization', `Bearer ${this.apiKey}`);
    headers.set('Accept', accept);
    headers.set('X-PDFPost-Source', SOURCE_HEADER);
    headers.set('User-Agent', USER_AGENT);
    if (options.body !== undefined) headers.set('Content-Type', 'application/json');
    if (options.idempotencyKey) headers.set('Idempotency-Key', options.idempotencyKey);

    const timeoutMs = options.timeoutMs ?? this.timeoutMs;
    const abort = createAbortContext(timeoutMs, options.signal);
    const init: RequestInit = {
      method,
      headers,
      signal: abort.signal,
      redirect: 'error',
    };
    if (options.body !== undefined) init.body = JSON.stringify(options.body);

    const classifyAbort = (meta?: UpstreamMeta): PdfPostTransportError | undefined => {
      if (abort.callerAborted()) {
        return new PdfPostTransportError('aborted', 'The PDFPost API request was aborted.', meta);
      }
      if (abort.timedOut()) {
        return new PdfPostTransportError('timeout', `PDFPost API did not respond within ${timeoutMs} ms.`, meta);
      }
      return undefined;
    };

    try {
      let response: Response;
      try {
        response = await this.fetchImpl(url, init);
      } catch (error) {
        const classified = classifyAbort();
        if (classified) throw classified;
        const detail = error instanceof Error ? error.message : String(error);
        throw new PdfPostTransportError('network', `Could not reach PDFPost API (${detail}).`);
      }

      const meta = parseUpstreamMeta(response.status, response.headers);
      if (!response.ok) {
        let body: unknown;
        try {
          const text = await response.text();
          if (text.trim()) {
            try {
              body = JSON.parse(text);
            } catch {
              body = { error: `http_${response.status}`, message: text.slice(0, 2000) };
            }
          } else {
            body = {
              error: `http_${response.status}`,
              message: response.statusText || `PDFPost API returned HTTP ${response.status}.`,
            };
          }
        } catch {
          const classified = classifyAbort(meta);
          if (classified) throw classified;
          body = {
            error: `http_${response.status}`,
            message: response.statusText || `PDFPost API returned HTTP ${response.status}.`,
          };
        }
        throw new PdfPostApiError(response.status, body, meta);
      }

      try {
        return await consume(response, meta);
      } catch (error) {
        if (error instanceof PdfPostTransportError || error instanceof PdfPostApiError) throw error;
        const classified = classifyAbort(meta);
        if (classified) throw classified;
        throw new PdfPostTransportError('network', 'PDFPost API response stream was interrupted.', meta);
      }
    } finally {
      abort.cleanup();
    }
  }
}
