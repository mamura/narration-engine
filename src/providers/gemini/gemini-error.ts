import type { ApiError } from '@google/genai';

const errorDefinitions = {
  INVALID_REQUEST: 'Gemini rejected the request.',
  AUTHENTICATION_FAILED: 'Gemini authentication failed.',
  PERMISSION_DENIED: 'Access to Gemini was denied.',
  RESOURCE_NOT_FOUND: 'The requested Gemini resource was not found.',
  REQUEST_TIMEOUT: 'The Gemini request timed out.',
  RATE_LIMIT_EXCEEDED: 'Gemini usage limit exceeded.',
  PROVIDER_ERROR: 'Gemini encountered an internal error.',
  PROVIDER_UNAVAILABLE: 'Gemini is temporarily unavailable.',
  UNKNOWN_API_ERROR: 'An unexpected Gemini API error occurred.',
} as const;

export type GeminiErrorCode = keyof typeof errorDefinitions;

const statusCodes: Partial<Record<number, GeminiErrorCode>> = {
  400: 'INVALID_REQUEST',
  401: 'AUTHENTICATION_FAILED',
  403: 'PERMISSION_DENIED',
  404: 'RESOURCE_NOT_FOUND',
  408: 'REQUEST_TIMEOUT',
  429: 'RATE_LIMIT_EXCEEDED',
  500: 'PROVIDER_ERROR',
  502: 'PROVIDER_UNAVAILABLE',
  503: 'PROVIDER_UNAVAILABLE',
  504: 'REQUEST_TIMEOUT',
};

export class GeminiError extends Error {
  readonly code: GeminiErrorCode;
  readonly status: number;

  constructor(error: ApiError) {
    const code = statusCodes[error.status] ?? 'UNKNOWN_API_ERROR';

    super(errorDefinitions[code], { cause: error });

    this.name = 'GeminiError';
    this.code = code;
    this.status = error.status;
  }
}
