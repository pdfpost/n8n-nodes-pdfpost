# n8n-nodes-pdfpost

Independent Git repository providing the n8n community node package for PDFPost Open API (`/api/v1/*`).

## Conventions

- **15 operations (P0 + P1 + P2)**; intentionally omits `templates:write` draft-authoring endpoints (use PDFPost console or `pdfpost-mcp` for authoring).
- Always send `X-PDFPost-Source: agent` and `User-Agent: PDFPost-Agent/n8n-nodes-pdfpost/0.1.0` to PDFPost API endpoints.
- Never send `Authorization` or `X-PDFPost-Source` headers to Cloudflare R2 presigned URLs (`uploadTempImage` PUT, `downloadArtifact` GET).
- Never auto-retry billed mutations (`POST /render`, `POST /render/batch`, `POST /deliver`, `POST /deliver/batch`); pass `Idempotency-Key` when provided.
- Email delivery separates variables: `POST /deliver` uses email-only `data` + slot-ordered `attachments: [{ pdfTemplateId, data }]` (`data: {}` skips a slot and its PDF quota); `POST /deliver/batch` puts `attachments` inside each `recipients[]` entry with no top-level `attachments`.
- Async `waitForCompletion` polling uses 1.25x backoff (capped at 10s), honors HTTP `429 Retry-After`, and raises `JobPollTimeoutError` carrying `jobId` + `lastJob`.

## Layout

- `credentials/PdfPostApi.credentials.ts` — API key credential & `GET /workspace` credential test.
- `lib/client.ts` — HTTP client, URL normalization, error hints, 2-step temp image upload, artifact download.
- `lib/polling.ts` — `waitForJob` async job poller.
- `nodes/PdfPost/PdfPost.node.ts` — Main node (`usableAsTool: true`, `listSearch` methods, 15 operations).
- `nodes/PdfPost/descriptions/` — Modular n8n property definitions.
- `tests/` — Vitest unit and local HTTP mock integration tests.

## Commands

```bash
npm run typecheck
npm run build
npm test
```
