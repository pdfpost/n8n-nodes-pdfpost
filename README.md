# n8n-nodes-pdfpost

Official community node for integrating [PDFPost](https://pdfpost.app) Open API (`/api/v1/*`) into **n8n** workflows and AI Agents (`usableAsTool: true`).

## Scope & Attribution

- **15 operations (P0 + P1 + P2)** covering execution, async job polling, dry-run validation, temporary image uploads, template discovery, audit logs, workspace quota, and usage overview.
- **No `templates:write` draft-authoring endpoints**: template creation/editing stays in the PDFPost console and [`@pdfpost/mcp`](https://mcp.pdfpost.app/api/mcp).
- **Source attribution**: every PDFPost Open API request sends `X-PDFPost-Source: agent` and `User-Agent: PDFPost-Agent/n8n-nodes-pdfpost/0.1.0`.
- **Safe presigned R2 transfers**: `Authorization` and `X-PDFPost-Source` headers are never sent to Cloudflare R2 presigned upload/download URLs.
- **No automatic retries on billed mutations**: use optional `idempotencyKey` (`Idempotency-Key` header, 24h replay) for safe retries.

## Operations (15)

| Resource | Operation | Open API Endpoint | Required Scope / Plan |
| :--- | :--- | :--- | :--- |
| **PDF** | `render` | `POST /api/v1/render` | `render` (`stream` binary PDF or `artifact` R2 URL) |
| **PDF** | `renderBatch` | `POST /api/v1/render/batch` | `render` (supports `waitForCompletion` + `downloadZip`) |
| **PDF** | `validate` | `POST /api/v1/validate` | `render` or `templates:read` (zero quota) |
| **PDF** | `uploadTempImage` | `POST /api/v1/render/batch-token` + R2 PUT | `render` (static `image/webp` or `image/svg+xml`, ≤ 5 MiB) |
| **Email** | `deliver` | `POST /api/v1/deliver` | `email` + Pro+ (separated `data` + per-slot `attachments`, supports `waitForCompletion`) |
| **Email** | `deliverBatch` | `POST /api/v1/deliver/batch` | `email` + Pro+ (per-recipient `data` + `attachments`, supports `waitForCompletion`) |
| **Job** | `get` | `GET /api/v1/jobs/{jobId}` | `render` or `email` by job type (optional `downloadArtifact`) |
| **Template** | `listPdf` | `GET /api/v1/templates` | `templates:read` |
| **Template** | `getPdf` | `GET /api/v1/templates/{templateId}` | `templates:read` |
| **Template** | `getPdfLogs` | `GET /api/v1/templates/{templateId}/logs` | `logs:read` |
| **Template** | `listEmail` | `GET /api/v1/email-templates` | `templates:read` + Pro+ |
| **Template** | `getEmail` | `GET /api/v1/email-templates/{emailTemplateId}` | `templates:read` + Pro+ |
| **Template** | `getEmailLogs` | `GET /api/v1/email-templates/{emailTemplateId}/logs` | `logs:read` + Pro+ |
| **Workspace** | `get` | `GET /api/v1/workspace` | `workspace:read` (also used for Credential Test) |
| **Workspace** | `getOverview` | `GET /api/v1/overview` | `workspace:overview` |

## Credentials

Create an API key in the PDFPost console (**Settings → API Keys**) and configure the **PDFPost API** credential:

- **API Key**: `ppk_...` (47 characters)
- **Base URL**: `https://api.pdfpost.app/api/v1` (bare origins are normalized to `/api/v1`)

## Development

```bash
npm install
npm run typecheck
npm run build
npm test
```

## License

MIT
