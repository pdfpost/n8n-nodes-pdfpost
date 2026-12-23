import { describe, expect, it, vi } from 'vitest';
import { PdfPostApiClient, PdfPostApiError } from '../lib/client';
import { JobPollTimeoutError, waitForJob } from '../lib/polling';

const VALID_KEY = `ppk_${'B'.repeat(43)}`;

describe('waitForJob', () => {
  it('returns immediately when job is already terminal', async () => {
    const client = {
      requestJson: vi.fn(async () => ({
        status: 200,
        data: { jobId: 'J1', status: 'succeeded' },
        meta: { httpStatus: 200 },
        headers: new Headers(),
      })),
    } as unknown as PdfPostApiClient;

    const result = await waitForJob(client, 'J1');
    expect(result.status).toBe('succeeded');
    expect(client.requestJson).toHaveBeenCalledTimes(1);
  });

  it('polls across non-terminal statuses with 1.25x backoff', async () => {
    const statuses = ['queued', 'processing', 'assembling', 'partial_failed'];
    let idx = 0;
    const sleeps: number[] = [];
    const client = {
      requestJson: vi.fn(async () => ({
        status: 200,
        data: { jobId: 'J2', status: statuses[idx++] },
        meta: { httpStatus: 200 },
        headers: new Headers(),
      })),
    } as unknown as PdfPostApiClient;

    let clock = 0;
    const result = await waitForJob(client, 'J2', {
      pollIntervalMs: 1000,
      pollTimeoutMs: 60_000,
      nowImpl: () => clock,
      sleepImpl: async (ms) => {
        sleeps.push(ms);
        clock += ms;
      },
    });

    expect(result.status).toBe('partial_failed');
    expect(sleeps).toEqual([1000, 1250, 1563]);
  });

  it('honors HTTP 429 retryAfterSecs while polling', async () => {
    let call = 0;
    const sleeps: number[] = [];
    const client = {
      requestJson: vi.fn(async () => {
        call++;
        if (call === 1) {
          throw new PdfPostApiError(
            429,
            { error: 'rate_limit_exceeded', message: 'slow down', retryAfterSecs: 3 },
            { httpStatus: 429, retryAfterSecs: 3 },
          );
        }
        return {
          status: 200,
          data: { jobId: 'J3', status: 'failed' },
          meta: { httpStatus: 200 },
          headers: new Headers(),
        };
      }),
    } as unknown as PdfPostApiClient;

    let clock = 0;
    const result = await waitForJob(client, 'J3', {
      pollIntervalMs: 1000,
      pollTimeoutMs: 30_000,
      nowImpl: () => clock,
      sleepImpl: async (ms) => {
        sleeps.push(ms);
        clock += ms;
      },
    });

    expect(result.status).toBe('failed');
    expect(sleeps).toEqual([3000]);
  });

  it('throws JobPollTimeoutError preserving jobId and lastJob', async () => {
    const client = new PdfPostApiClient({
      apiKey: VALID_KEY,
      fetchImpl: (async () =>
        new Response(JSON.stringify({ jobId: 'J4', status: 'processing', progressPct: 40 }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })) as unknown as typeof fetch,
    });

    let clock = 0;
    await expect(
      waitForJob(client, 'J4', {
        pollIntervalMs: 1000,
        pollTimeoutMs: 2500,
        nowImpl: () => clock,
        sleepImpl: async (ms) => {
          clock += ms;
        },
      }),
    ).rejects.toMatchObject({
      name: 'JobPollTimeoutError',
      jobId: 'J4',
      lastJob: { jobId: 'J4', status: 'processing', progressPct: 40 },
    } satisfies Partial<JobPollTimeoutError>);
  });
});
