export class AppError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly statusCode: number = 500,
    public readonly details?: unknown
  ) {
    super(message);
    this.name = 'AppError';
    Error.captureStackTrace(this, this.constructor);
  }
}

export class ValidationError extends AppError {
  constructor(message: string, details?: unknown) {
    super('VALIDATION_ERROR', message, 400, details);
    this.name = 'ValidationError';
  }
}

export class NotFoundError extends AppError {
  constructor(resource: string, identifier: string) {
    super('NOT_FOUND', `${resource} not found: ${identifier}`, 404);
    this.name = 'NotFoundError';
  }
}

export class ProviderError extends AppError {
  constructor(
    public readonly provider: string,
    message: string,
    public readonly providerCode?: string,
    statusCode: number = 502
  ) {
    super('PROVIDER_ERROR', `[${provider}] ${message}`, statusCode, { provider, providerCode });
    this.name = 'ProviderError';
  }
}

export class ConfigurationError extends AppError {
  constructor(message: string) {
    super('CONFIGURATION_ERROR', message, 500);
    this.name = 'ConfigurationError';
  }
}

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}

export function toAppError(error: unknown): AppError {
  if (isAppError(error)) return error;
  // Fastify/AJV request-validation failures carry a `validation` array and
  // statusCode 400. They are client errors, not internal errors (audit fix:
  // previously surfaced as 500 INTERNAL_ERROR).
  if (
    error &&
    typeof error === 'object' &&
    'validation' in error &&
    Array.isArray((error as { validation: unknown }).validation)
  ) {
    const message = error instanceof Error ? error.message : 'Request validation failed';
    return new ValidationError(message, (error as { validation: unknown }).validation);
  }
  if (error instanceof Error) {
    return new AppError('INTERNAL_ERROR', error.message, 500);
  }
  return new AppError('UNKNOWN_ERROR', 'An unknown error occurred', 500);
}