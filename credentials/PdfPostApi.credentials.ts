import type {
  IAuthenticateGeneric,
  ICredentialTestRequest,
  ICredentialType,
  INodeProperties,
} from 'n8n-workflow';

export class PdfPostApi implements ICredentialType {
  name = 'pdfPostApi';
  displayName = 'PDFPost API';
  documentationUrl = 'https://pdfpost.app/docs';
  icon = 'file:../nodes/PdfPost/pdfpost.svg' as const;

  properties: INodeProperties[] = [
    {
      displayName: 'API Key',
      name: 'apiKey',
      type: 'string',
      typeOptions: { password: true },
      required: true,
      default: '',
      placeholder: 'ppk_...',
      description:
        'PDFPost API key (starts with ppk_, 47 characters). Create keys in the PDFPost console under Settings → API Keys.',
    },
    {
      displayName: 'Base URL',
      name: 'baseUrl',
      type: 'string',
      default: 'https://api.pdfpost.app/api/v1',
      placeholder: 'https://api.pdfpost.app/api/v1',
      description:
        'PDFPost Open API base URL. Bare origins are automatically normalized to /api/v1.',
    },
  ];

  authenticate: IAuthenticateGeneric = {
    type: 'generic',
    properties: {
      headers: {
        Authorization: '=Bearer {{$credentials.apiKey.trim()}}',
        'X-PDFPost-Source': 'agent',
      },
    },
  };

  test: ICredentialTestRequest = {
    request: {
      baseURL: '={{$credentials.baseUrl.trim().replace(/\\/+$/, "").replace(/^(https?:\\/\\/[^/]+)$/i, "$1/api/v1")}}',
      url: '/workspace',
      method: 'GET',
      headers: {
        'X-PDFPost-Source': 'agent',
        'User-Agent': 'PDFPost-Agent/n8n-nodes-pdfpost/0.1.0',
      },
    },
  };
}
