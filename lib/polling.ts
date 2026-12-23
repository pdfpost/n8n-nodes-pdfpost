import { PdfPostApiClient, PdfPostApiError } from './client';

export const TERMINAL_JOB_STATUSES = new Set(['succeeded', 'partial_failed', 'failed']);
export const DEFAULT_POLL_INTERVAL_MS = 2_000;
export const DEFAULT_POLL_TIMEOUT_MS = 120_000;
export const DEFAULT_MAX_POLL_INTERVAL_MS = 10_000;

export interface JobResponse {
  jobId: string;
  status: string;
  downloadUrl?: string | null;
  downloadFilename?: string | null;
  artifactExpired?: boolean;
  [key: string]: unknown;
}

export interface WaitForJobOptions {
  pollIntervalMs?: number;
  pollTimeoutMs?: number;
  maxPollIntervalMs?: number;
  sleepImpl?: (ms: number) => Promise<void>;
  nowImpl?: () => number;
}

export class JobPollTimeoutError extends Error {
  readonly jobId: string;
  readonly lastJob?: JobResponse;
  readonly timeoutMs: number;

  constructor(jobId: string, timeoutMs: number, lastJob?: JobResponse) {
    const status = lastJob?.status ?? 'unknown';
    super(
      `Timed out after ${Math.round(timeoutMs / 1000)}s waiting for job ${jobId} (last status: ${status}). Use Get Job with jobId="${jobId}" to continue checking without resubmitting.`,
    );
    this.name = 'JobPollTimeoutError';
    this.jobId = jobId;
    this.timeoutMs = timeoutMs;
    this.lastJob = lastJob;
  }
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export async function waitForJob(
  client: PdfPostApiClient,
  jobId: string,
  options: WaitForJobOptions = {},
): Promise<JobResponse> {
  const initialIntervalMs = Math.max(50, options.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS);
  const timeoutMs = Math.max(100, options.pollTimeoutMs ?? DEFAULT_POLL_TIMEOUT_MS);
  const maxIntervalMs = Math.max(initialIntervalMs, options.maxPollIntervalMs ?? DEFAULT_MAX_POLL_INTERVAL_MS);
  const sleep = options.sleepImpl ?? defaultSleep;
  const now = options.nowImpl ?? Date.now;

  const deadline = now() + timeoutMs;
  let currentIntervalMs = initialIntervalMs;
  let lastJob: JobResponse | undefined;

  while (true) {
    let waitMs: number;
    try {
      const res = await client.requestJson<JobResponse>('GET', `/jobs/${encodeURIComponent(jobId)}`);
      lastJob = res.data;
      if (TERMINAL_JOB_STATUSES.has(res.data.status)) {
        return res.data;
      }
      waitMs = currentIntervalMs;
      currentIntervalMs = Math.min(maxIntervalMs, Math.round(currentIntervalMs * 1.25));
    } catch (error) {
      if (error instanceof PdfPostApiError && error.status === 429) {
        const remainingMs = deadline - now();
        if (remainingMs <= 0) {
          throw new JobPollTimeoutError(jobId, timeoutMs, lastJob);
        }
        const retrySecs =
          error.meta.retryAfterSecs ??
          (typeof (error.body as Record<string, unknown>)?.retryAfterSecs === 'number'
            ? ((error.body as Record<string, unknown>).retryAfterSecs as number)
            : 2);
        waitMs = Math.max(100, Math.min(remainingMs, Math.ceil(retrySecs * 1000)));
      } else {
        throw error;
      }
    }

    const remainingMs = deadline - now();
    if (remainingMs <= 0) {
      throw new JobPollTimeoutError(jobId, timeoutMs, lastJob);
    }
    await sleep(Math.min(waitMs, remainingMs));
  }
}
